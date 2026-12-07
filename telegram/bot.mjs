#!/usr/bin/env node
/**
 * Wickless Telegram bot.
 *
 *   /markets                          prices, leverage limits, open interest
 *   /band SOL long 5x [$100]          the suggested band and what it means
 *   /trade SOL long $100 5x           a ticket: review it in the mini app, sign it in Solflare
 *   /watch <wallet>                   alerts when a band engages, goes flat, recovers or closes
 *   /positions [wallet], /unwatch
 *
 * The bot never holds keys. A trade is signed in the person's own wallet: the "Sign in Solflare"
 * button opens the prefilled Wickless ticket inside the Solflare app's browser.
 */
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { Bot, InlineKeyboard } from "grammy";
import { computeSmartBand, priceDigits, validateBandPreview } from "../agent/band-math.mjs";

const here = (p) => new URL(p, import.meta.url);
if (existsSync(here(".env"))) process.loadEnvFile(here(".env"));

const TOKEN = process.env.TELEGRAM_BOT_TOKEN?.trim();
if (!TOKEN) {
  process.stderr.write("wickless-bot: set TELEGRAM_BOT_TOKEN in telegram/.env\n");
  process.exit(1);
}
const API = (process.env.WICKLESS_API || "https://getwickless.vercel.app").replace(/\/+$/, "");
const DATA_FILE = process.env.WICKLESS_BOT_DATA || here("data.json").pathname;
const POLL_SECS = Number(process.env.WICKLESS_ALERT_SECS || 30);
const MAX_WALLETS_PER_CHAT = 3;
const MAX_WALLETS = 300;

// ---------------------------------------------------------------------------
// Wickless API and formatting
// ---------------------------------------------------------------------------

async function api(path) {
  const res = await fetch(`${API}${path}`, { signal: AbortSignal.timeout(30_000) });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

const overview = (wallet) => api(`/api/overview${wallet ? `?wallet=${wallet}` : ""}`);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const usd = (n) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const px = (n) => `$${n.toLocaleString("en-US", { minimumFractionDigits: priceDigits(n), maximumFractionDigits: priceDigits(n) })}`;
const compact = (n) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : usd(n));
const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const sideName = (isLong) => (isLong ? "long" : "short");

const appUrl = (params = {}) => `${API}/app?${new URLSearchParams({ tab: "trade", ...params })}`;
const solflare = (url) => `https://solflare.com/ul/v1/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(API)}`;
const phantom = (url) => `https://phantom.app/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(API)}`;

function isWallet(s) {
  return typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
}

function symbolOf(s) {
  const t = (s || "").toUpperCase().replace(/-PERP$/, "");
  return t ? `${t}-PERP` : null;
}

/** Reads "SOL long $100 5x" in any order: market, side, $collateral or plain number, Nx leverage. */
function parseTrade(args) {
  const out = { symbol: null, side: null, collateral: null, leverage: null };
  for (const raw of args) {
    const a = raw.toLowerCase();
    if (a === "long" || a === "short") out.side = a;
    else if (/^\d+(\.\d+)?x$/.test(a)) out.leverage = Number(a.slice(0, -1));
    else if (/^\$?\d+(\.\d+)?$/.test(a)) {
      const n = Number(a.replace("$", ""));
      // A bare number: leverage if small and leverage is missing and it isn't marked as dollars.
      if (!a.startsWith("$") && out.leverage === null && out.collateral !== null) out.leverage = n;
      else if (out.collateral === null) out.collateral = n;
      else out.leverage = n;
    } else if (/^[a-z]{2,10}(-perp)?$/.test(a)) out.symbol = symbolOf(a);
  }
  return out;
}

async function marketFor(symbol) {
  const o = await overview();
  const m = o.markets.find((x) => x.symbol === symbol);
  if (!m) throw new Error(`No ${symbol} market. Markets: ${o.markets.map((x) => x.symbol.replace("-PERP", "")).join(", ")}`);
  return { o, m };
}

function bandText(m, side, leverage, collateral) {
  const isLong = side === "long";
  const band = computeSmartBand(m.price, isLong, leverage);
  const p = validateBandPreview({
    collateralUsdc: collateral,
    maxBaseQty: (collateral * leverage) / m.price,
    entryPrice: m.price,
    bandLow: band.bandLow,
    bandHigh: band.bandHigh,
    isLong,
    rebalanceFeeBps: m.rebalanceFeeBps,
    takerFeeBps: m.takerFeeBps,
    maxLeverage: m.maxLeverage,
  });
  const pct = (v) => `${(((v - m.price) / m.price) * 100).toFixed(1)}%`;
  const [full, flat] = isLong ? [band.bandHigh, band.bandLow] : [band.bandLow, band.bandHigh];
  const text = p.valid
    ? [
        `<b>${esc(m.symbol)} ${side} · ${usd(collateral)} at ${leverage}x</b> (${usd(p.notional)})`,
        `Price ${px(m.price)}`,
        "",
        `Band <b>${px(band.bandLow)} – ${px(band.bandHigh)}</b> (${pct(band.bandLow)} to ${pct(band.bandHigh)})`,
        `• Full size ${isLong ? "above" : "below"} ${px(full)}`,
        `• Shrinks step by step inside the band, flat ${isLong ? "below" : "above"} ${px(flat)}: not liquidated`,
        `• Grows back if price returns`,
        "",
        `Worst case: ${usd(p.worstCaseLoss)} (${p.riskUsedPct.toFixed(0)}% of the limit)`,
        `A normal perp would liquidate at <b>${px(p.hardLiqPrice)}</b>`,
      ].join("\n")
    : `That trade doesn't fit: ${esc(p.reason)}.`;
  return { text, band, valid: p.valid };
}

function ticketKeyboard(params) {
  const url = appUrl(params);
  return new InlineKeyboard()
    .webApp("Review in Telegram", url)
    .row()
    .url("Sign in Solflare", solflare(url))
    .url("Phantom", phantom(url));
}

// ---------------------------------------------------------------------------
// Watch list (small JSON file)
// ---------------------------------------------------------------------------

function loadData() {
  try {
    return JSON.parse(readFileSync(DATA_FILE, "utf8"));
  } catch {
    return { chats: {}, seen: {} };
  }
}
const data = loadData();
function saveData() {
  writeFileSync(`${DATA_FILE}.tmp`, JSON.stringify(data));
  renameSync(`${DATA_FILE}.tmp`, DATA_FILE);
}
const walletsOf = (chatId) => data.chats[chatId]?.wallets ?? [];

// ---------------------------------------------------------------------------
// Bot
// ---------------------------------------------------------------------------

const bot = new Bot(TOKEN);
const HTML = { parse_mode: "HTML", link_preview_options: { is_disabled: true } };

const HELP = [
  "<b>Wickless</b>: perps on Solana with a price band instead of a liquidation price. If a wick hits the band, the position shrinks instead of being wiped out, and grows back if price returns.",
  "",
  "/markets: prices and limits",
  "/band SOL long 5x: the suggested band for a trade",
  "/trade SOL long $100 5x: a ticket to sign in Solflare",
  "/watch &lt;wallet&gt;: alerts when your band engages or recovers",
  "/positions: your open positions",
  "/unwatch: stop alerts",
  "",
  "Runs on Solana devnet with test USDC. You sign every trade in your own wallet; this bot never holds keys.",
].join("\n");

bot.command(["start", "help"], (ctx) =>
  ctx.reply(HELP, {
    ...HTML,
    reply_markup:
      ctx.chat.type === "private"
        ? new InlineKeyboard().webApp("Open Wickless", appUrl()).row().url("Open in Solflare", solflare(appUrl()))
        : new InlineKeyboard().url("Open Wickless", appUrl()),
  })
);

bot.command(["markets", "price", "prices"], async (ctx) => {
  const o = await overview();
  const lines = o.markets.map(
    (m) =>
      `<b>${esc(m.symbol)}</b> ${px(m.price)}${m.priceStale ? " (price stale)" : ""}\n` +
      `   up to ${m.maxLeverage}x · OI ${compact(m.longNotional + m.shortNotional)} · room ${compact(m.openInterestCapacity)}`
  );
  await ctx.reply([`Wickless on ${o.cluster}`, "", ...lines].join("\n"), HTML);
});

bot.command("band", async (ctx) => {
  const t = parseTrade(ctx.match.split(/\s+/).filter(Boolean));
  if (!t.symbol || !t.side || !t.leverage) return ctx.reply("Try: /band SOL long 5x  (or /band BTC short 3x $200)");
  const { m } = await marketFor(t.symbol);
  const collateral = t.collateral ?? 100;
  const b = bandText(m, t.side, t.leverage, collateral);
  await ctx.reply(b.text, {
    ...HTML,
    reply_markup: b.valid && ctx.chat.type === "private" ? ticketKeyboard({ market: m.symbol, side: t.side, collateral: String(collateral), leverage: String(t.leverage) }) : undefined,
  });
});

bot.command("trade", async (ctx) => {
  const t = parseTrade(ctx.match.split(/\s+/).filter(Boolean));
  if (!t.symbol || !t.side || !t.collateral || !t.leverage) return ctx.reply("Try: /trade SOL long $100 5x");
  const { m } = await marketFor(t.symbol);
  if (t.leverage > m.maxLeverage) return ctx.reply(`${m.symbol} allows up to ${m.maxLeverage}x.`);
  const b = bandText(m, t.side, t.leverage, t.collateral);
  if (!b.valid) return ctx.reply(b.text, HTML);
  const params = { market: m.symbol, side: t.side, collateral: String(t.collateral), leverage: String(t.leverage), bandLow: String(b.band.bandLow), bandHigh: String(b.band.bandHigh) };
  await ctx.reply(`${b.text}\n\nCheck the ticket, then sign in your wallet. Nothing is sent until you do.`, {
    ...HTML,
    reply_markup: ctx.chat.type === "private" ? ticketKeyboard(params) : new InlineKeyboard().url("Open ticket", appUrl(params)),
  });
});

bot.command("watch", async (ctx) => {
  const wallet = ctx.match.trim();
  if (!isWallet(wallet)) return ctx.reply("Send your wallet address: /watch <address>");
  const chat = (data.chats[ctx.chat.id] ??= { wallets: [] });
  if (chat.wallets.includes(wallet)) return ctx.reply(`Already watching ${short(wallet)}.`);
  if (chat.wallets.length >= MAX_WALLETS_PER_CHAT) return ctx.reply(`Up to ${MAX_WALLETS_PER_CHAT} wallets per chat. /unwatch one first.`);
  if (new Set(Object.values(data.chats).flatMap((c) => c.wallets)).size >= MAX_WALLETS) return ctx.reply("The alert list is full right now. Try again later.");
  const o = await overview(wallet);
  chat.wallets.push(wallet);
  remember(wallet, o.positions);
  saveData();
  const open = o.positions.filter((p) => p.isOpen).length;
  await ctx.reply(
    `Watching ${short(wallet)} (${open} open position${open === 1 ? "" : "s"}). I'll message you when a band starts shrinking a position, when it goes flat, when it is back to full size, and when it closes.`
  );
});

bot.command("unwatch", (ctx) => {
  const arg = ctx.match.trim();
  const chat = data.chats[ctx.chat.id];
  if (!chat?.wallets.length) return ctx.reply("Not watching any wallet here.");
  chat.wallets = arg ? chat.wallets.filter((w) => w !== arg) : [];
  saveData();
  return ctx.reply(arg ? `Stopped watching ${short(arg)}.` : "Stopped all alerts in this chat.");
});

bot.command("positions", async (ctx) => {
  const arg = ctx.match.trim();
  const wallets = arg ? [arg] : walletsOf(ctx.chat.id);
  if (!wallets.length || !wallets.every(isWallet)) return ctx.reply("Try: /positions <wallet>  (or /watch it first)");
  for (const wallet of wallets) {
    const o = await overview(wallet);
    const open = o.positions.filter((p) => p.isOpen);
    const lines = open.map(
      (p) =>
        `<b>${esc(p.symbol)} ${sideName(p.isLong)}</b> #${p.positionId}: ${usd(p.liveEquity)} (${p.unrealizedPnl >= 0 ? "+" : ""}${usd(p.unrealizedPnl)})\n` +
        `   band ${px(p.bandLow)}–${px(p.bandHigh)} · size ${p.currentWeightPct.toFixed(0)}% · <a href="${API}/t/${p.address}">card</a>`
    );
    await ctx.reply([`<b>${short(wallet)}</b> · ${usd(o.walletUsdc)} USDC`, ...(lines.length ? lines : ["No open positions."])].join("\n"), HTML);
  }
});

bot.on("message:text", (ctx) => (ctx.chat.type === "private" ? ctx.reply("Send /help to see what I can do.") : undefined));

bot.catch((err) => {
  const ctx = err.ctx;
  const message = err.error instanceof Error ? err.error.message : String(err.error);
  console.error(`update ${ctx.update.update_id}:`, message);
  ctx.reply(`Sorry, that didn't work: ${message}`).catch(() => {});
});

// ---------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------

/** full / partial (25% steps) / flat, so a position moving inside the band alerts at most once per step. */
function stage(p) {
  if (!p.isOpen) return "closed";
  if (p.currentWeightPct >= 99.95) return "full";
  if (p.currentWeightPct <= 0.05) return "flat";
  return `p${Math.ceil(p.currentWeightPct / 25)}`;
}

function remember(wallet, positions) {
  const seen = (data.seen[wallet] = {});
  for (const p of positions) if (p.isOpen) seen[p.address] = stage(p);
}

function alertText(p, before, now) {
  const head = `<b>${esc(p.symbol)} ${sideName(p.isLong)}</b> #${p.positionId} at ${px(p.currentPrice)}`;
  const band = `${px(p.bandLow)}–${px(p.bandHigh)}`;
  if (now === "closed") return `${head}: closed. Paid out ${usd(p.settledPayout ?? p.liveEquity)}.`;
  if (now === "full") return `${head}: back to full size. Price left the band ${band}.`;
  if (now === "flat")
    return `${head}: flat. Price went through the band ${band}; the position is parked with ${usd(p.liveEquity)}, not liquidated. A normal perp would have been liquidated at ${px(p.hardPerpLiqPrice)}. It re-levers if price comes back.`;
  const growing = before === "flat" || (before.startsWith("p") && Number(now.slice(1)) > Number(before.slice(1)));
  return `${head}: ${growing ? "growing back" : "band engaged"}, size now ${p.currentWeightPct.toFixed(0)}% (band ${band}). Equity ${usd(p.liveEquity)}.${growing ? "" : ` A normal perp would liquidate at ${px(p.hardPerpLiqPrice)}.`}`;
}

async function checkAlerts() {
  const watchers = new Map();
  for (const [chatId, chat] of Object.entries(data.chats)) for (const w of chat.wallets) watchers.set(w, [...(watchers.get(w) ?? []), chatId]);
  let changed = false;
  for (const [wallet, chats] of watchers) {
    let o;
    try {
      o = await overview(wallet);
    } catch (err) {
      console.error(`alerts ${short(wallet)}:`, err.message);
      continue;
    }
    const seen = (data.seen[wallet] ??= {});
    for (const p of o.positions) {
      const before = seen[p.address];
      const now = stage(p);
      if (before === undefined) {
        if (p.isOpen) {
          seen[p.address] = now;
          changed = true;
        }
        continue;
      }
      if (before === now) continue;
      if (now === "closed") delete seen[p.address];
      else seen[p.address] = now;
      changed = true;
      const text = alertText(p, before, now);
      for (const chatId of chats) {
        await bot.api
          .sendMessage(chatId, text, { ...HTML, reply_markup: new InlineKeyboard().url("View", `${API}/t/${p.address}`) })
          .catch((err) => console.error(`send ${chatId}:`, err.message));
      }
    }
  }
  if (changed) saveData();
}

async function alertLoop() {
  for (;;) {
    await checkAlerts().catch((err) => console.error("alerts:", err.message));
    await new Promise((r) => setTimeout(r, POLL_SECS * 1000));
  }
}

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

await bot.api.setMyCommands([
  { command: "trade", description: "Ticket: /trade SOL long $100 5x" },
  { command: "band", description: "Suggested band: /band SOL long 5x" },
  { command: "markets", description: "Prices and limits" },
  { command: "watch", description: "Band alerts for a wallet" },
  { command: "positions", description: "Open positions" },
  { command: "unwatch", description: "Stop alerts" },
  { command: "help", description: "What this bot does" },
]);
await bot.api.setChatMenuButton({ menu_button: { type: "web_app", text: "Wickless", web_app: { url: appUrl() } } });
await bot.api
  .setMyDescription(
    "Wickless: Solana perps with a price band instead of a liquidation price. Get suggested bands, build a trade and sign it in Solflare, and get an alert when a wick hits your band. Devnet, test USDC."
  )
  .catch(() => {});
await bot.api.setMyShortDescription("Solana perps that survive the wick. Bands, tickets, alerts.").catch(() => {});

const me = await bot.api.getMe();
console.log(`wickless-bot: @${me.username} on ${API}, alerts every ${POLL_SECS}s`);
alertLoop();
bot.start({ drop_pending_updates: true });
