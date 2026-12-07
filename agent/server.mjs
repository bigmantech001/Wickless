#!/usr/bin/env node
/**
 * Wickless agent server (MCP, stdio).
 *
 * Lets an AI assistant read Wickless markets and positions, size a band, and open or close band
 * positions. A person approves every trade, in one of three ways (WICKLESS_APPROVAL):
 *
 *   wallet  (default without an agent key) The agent never signs. It prepares the trade and returns
 *           an approval link that opens the Wickless app with the ticket filled in; the person
 *           checks it and signs in their own wallet (Solflare, Phantom).
 *   confirm (default with an agent key) The agent's own key signs, but only after the person says
 *           yes in the assistant itself (MCP elicitation). Clients that cannot ask are refused.
 *   auto    The agent's key signs within the limits below, without asking. For test bots.
 *
 * It talks to the public Wickless API (the same one the web app uses), which simulates every
 * transaction before returning it. Before signing, the server checks that the transaction only
 * calls the Wickless, associated-token and compute-budget programs and that the agent pays the fee.
 */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ComputeBudgetProgram, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { z } from "zod";
import { computeSmartBand, priceDigits, validateBandPreview } from "./band-math.mjs";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const API = (process.env.WICKLESS_API || "https://getwickless.vercel.app").replace(/\/+$/, "");
const AGENT_KEY = loadKeypair(process.env.WICKLESS_AGENT_KEY);
const USER_WALLET = parseKey(process.env.WICKLESS_WALLET, "WICKLESS_WALLET");
const APPROVAL = (process.env.WICKLESS_APPROVAL || (AGENT_KEY ? "confirm" : "wallet")).toLowerCase();
const MAX_COLLATERAL = Number(process.env.WICKLESS_MAX_COLLATERAL_USDC || 1_000);
const MAX_LEVERAGE = Number(process.env.WICKLESS_MAX_LEVERAGE || 5);
const SESSION_LIMIT = Number(process.env.WICKLESS_SESSION_LIMIT_USDC || 5_000);
const ALLOW_MAINNET = process.env.WICKLESS_ALLOW_MAINNET === "1";
const ORDER_TTL_MS = 15 * 60_000;

if (!["wallet", "confirm", "auto"].includes(APPROVAL)) fatal(`WICKLESS_APPROVAL must be wallet, confirm or auto (got "${APPROVAL}")`);
if (APPROVAL !== "wallet" && !AGENT_KEY) fatal(`WICKLESS_APPROVAL=${APPROVAL} signs with the agent's key: set WICKLESS_AGENT_KEY to a keypair file`);
if (APPROVAL === "wallet" && AGENT_KEY) fatal("WICKLESS_APPROVAL=wallet never signs: leave WICKLESS_AGENT_KEY unset, or choose confirm or auto");

/** The account the agent trades for: its own key, else the person's wallet. */
const ACCOUNT = AGENT_KEY?.publicKey ?? USER_WALLET;

function fatal(message) {
  process.stderr.write(`wickless-agent: ${message}\n`);
  process.exit(1);
}

function parseKey(value, name) {
  if (!value) return null;
  try {
    return new PublicKey(value);
  } catch {
    fatal(`${name} is not a valid Solana address`);
  }
}

function loadKeypair(path) {
  if (!path) return null;
  try {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
  } catch (err) {
    fatal(`could not read the keypair in WICKLESS_AGENT_KEY (${err.message})`);
  }
}

// ---------------------------------------------------------------------------
// Wickless API
// ---------------------------------------------------------------------------

async function api(path, body) {
  const res = await fetch(`${API}${path}`, {
    method: body ? "POST" : "GET",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(45_000),
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok || data.ok === false) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function overview(wallet) {
  return api(`/api/overview${wallet ? `?wallet=${wallet.toBase58()}` : ""}`);
}

async function market(symbol) {
  const o = await overview();
  const m = o.markets.find((x) => x.symbol === normalizeSymbol(symbol));
  if (!m) throw new Error(`Unknown market ${symbol}. Markets: ${o.markets.map((x) => x.symbol).join(", ")}`);
  return { o, m };
}

function normalizeSymbol(symbol) {
  const s = symbol.trim().toUpperCase();
  return s.endsWith("-PERP") ? s : `${s}-PERP`;
}

const round = (n, d = 2) => Number(n.toFixed(d));
const usd = (n) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const px = (n) => `$${n.toLocaleString("en-US", { minimumFractionDigits: priceDigits(n), maximumFractionDigits: priceDigits(n) })}`;

function explorer(signature, cluster) {
  return `https://explorer.solana.com/tx/${signature}${cluster === "mainnet-beta" ? "" : `?cluster=${cluster}`}`;
}

function appLink(params) {
  return `${API}/app?${new URLSearchParams({ tab: "trade", ...params })}`;
}

// ---------------------------------------------------------------------------
// Pending orders and signing
// ---------------------------------------------------------------------------

/** Prepared trades waiting for approval, by id. Rebuilt with a fresh blockhash when executed. */
const orders = new Map();
let sessionCollateral = 0;

function saveOrder(order) {
  const now = Date.now();
  for (const [id, o] of orders) if (now - o.createdAt > ORDER_TTL_MS) orders.delete(id);
  const id = randomUUID().slice(0, 8);
  orders.set(id, { ...order, createdAt: now });
  return id;
}

function checkLimits(collateralUsdc, leverage) {
  if (collateralUsdc > MAX_COLLATERAL) throw new Error(`Collateral ${usd(collateralUsdc)} is above this agent's limit of ${usd(MAX_COLLATERAL)} per trade (WICKLESS_MAX_COLLATERAL_USDC)`);
  if (leverage > MAX_LEVERAGE) throw new Error(`Leverage ${leverage}x is above this agent's limit of ${MAX_LEVERAGE}x (WICKLESS_MAX_LEVERAGE)`);
  if (APPROVAL !== "wallet" && sessionCollateral + collateralUsdc > SESSION_LIMIT) {
    throw new Error(`This session has opened ${usd(sessionCollateral)}; another ${usd(collateralUsdc)} would pass the ${usd(SESSION_LIMIT)} session limit (WICKLESS_SESSION_LIMIT_USDC)`);
  }
}

const ATA_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

/** Signs a transaction the API built, after checking it only touches Wickless and is paid by the agent. */
async function signAndSubmit(base64, programId) {
  const tx = Transaction.from(Buffer.from(base64, "base64"));
  if (!tx.feePayer?.equals(AGENT_KEY.publicKey)) throw new Error("Refused to sign: the transaction is not paid by the agent's key");
  const allowed = new Set([programId, ATA_PROGRAM, ComputeBudgetProgram.programId.toBase58()]);
  const foreign = tx.instructions.map((ix) => ix.programId.toBase58()).filter((p) => !allowed.has(p));
  if (foreign.length) throw new Error(`Refused to sign: the transaction calls programs outside Wickless (${foreign.join(", ")})`);
  tx.partialSign(AGENT_KEY);
  const { signature } = await api("/api/submit", { transaction: tx.serialize().toString("base64") });
  return signature;
}

/** confirm mode: asks the person in the assistant. Returns true only on an explicit yes. */
async function askPerson(message) {
  if (APPROVAL === "auto") return true;
  if (!mcp.server.getClientCapabilities()?.elicitation) {
    throw new Error(
      "This assistant cannot show an approval prompt (no MCP elicitation support), so the trade was not sent. " +
        "Use WICKLESS_APPROVAL=wallet to approve in your wallet, or auto to let the agent trade within its limits."
    );
  }
  const res = await mcp.server.elicitInput({
    message,
    requestedSchema: {
      type: "object",
      properties: { approve: { type: "boolean", title: "Approve and sign", description: "Sign this with the agent's key and send it" } },
      required: ["approve"],
    },
  });
  return res.action === "accept" && res.content?.approve === true;
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------

const mcp = new McpServer(
  { name: "wickless", version: "0.1.0" },
  {
    instructions:
      "Wickless is a Solana perps exchange where a position has a price band instead of a liquidation price: " +
      "if price moves into the band, a keeper shrinks the position step by step, and grows it back if price returns. " +
      "Typical flow: wickless_get_markets, wickless_suggest_band, wickless_prepare_open, then wickless_execute (or, in wallet " +
      "approval mode, give the person the approval link). Always show the person the band, worst-case loss and where a normal " +
      "perp would have liquidated before they approve. Never call wickless_execute for a trade the person has not asked for.",
  }
);

function result(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

function tool(name, config, handler) {
  mcp.registerTool(name, config, async (args) => {
    try {
      return result(await handler(args));
    } catch (err) {
      return { isError: true, content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }] };
    }
  });
}

const READ = { readOnlyHint: true, openWorldHint: true };
const symbolArg = z.string().describe("Market symbol such as SOL-PERP or SOL");
const sideArg = z.enum(["long", "short"]);

tool(
  "wickless_get_markets",
  { title: "Wickless: markets", description: "Live Wickless markets: price and its age, leverage limit, fees, open interest and how much more the pool can back.", inputSchema: { symbol: symbolArg.optional() }, annotations: READ },
  async ({ symbol }) => {
    const o = await overview();
    const want = symbol ? normalizeSymbol(symbol) : null;
    return {
      network: o.cluster,
      markets: o.markets
        .filter((m) => !want || m.symbol === want)
        .map((m) => ({
          symbol: m.symbol,
          price: m.price,
          priceAgeSecs: m.priceAgeSecs,
          priceStale: m.priceStale,
          oracle: m.oracleSource,
          maxLeverage: m.maxLeverage,
          takerFeeBps: m.takerFeeBps,
          rebalanceFeeBps: m.rebalanceFeeBps,
          longOpenInterestUsd: round(m.longNotional),
          shortOpenInterestUsd: round(m.shortNotional),
          capacityUsd: round(m.openInterestCapacity),
          maxPositionNotionalUsd: m.maxPositionNotional,
          paused: m.paused,
          wickSaves: m.wickSavesCount,
        })),
    };
  }
);

tool(
  "wickless_get_account",
  {
    title: "Wickless: account",
    description: "Balances and band positions of a wallet (default: the account this agent trades for). Shows each position's band, how much of it is active and its live equity.",
    inputSchema: { wallet: z.string().optional().describe("Wallet address; defaults to the agent's account") },
    annotations: READ,
  },
  async ({ wallet }) => {
    const owner = wallet ? parseKey(wallet, "wallet") : ACCOUNT;
    if (!owner) throw new Error("No account: pass a wallet, or set WICKLESS_WALLET or WICKLESS_AGENT_KEY");
    const o = await overview(owner);
    return {
      network: o.cluster,
      wallet: owner.toBase58(),
      usdc: round(o.walletUsdc),
      sol: round(o.walletSol, 4),
      openPositions: o.positions
        .filter((p) => p.isOpen)
        .map((p) => ({
          symbol: p.symbol,
          positionId: p.positionId,
          side: p.isLong ? "long" : "short",
          collateralUsd: round(p.collateralDeposited),
          equityUsd: round(p.liveEquity),
          unrealizedPnlUsd: round(p.unrealizedPnl),
          entryPrice: p.entryPrice,
          currentPrice: p.currentPrice,
          band: [p.bandLow, p.bandHigh],
          activeSizePct: round(p.currentWeightPct, 1),
          lowestSizePct: round(p.minWeightPctSeen, 1),
          normalPerpWouldLiquidateAt: round(p.hardPerpLiqPrice, priceDigits(p.entryPrice)),
          rebalances: p.rebalanceTicks,
        })),
      closedPositions: o.positions.filter((p) => !p.isOpen).length,
    };
  }
);

tool(
  "wickless_suggest_band",
  {
    title: "Wickless: suggest a band",
    description: "The band the app would suggest for a trade, and what it means: worst-case loss, how much of the solvency limit it uses, and where a normal perp would liquidate. Read-only.",
    inputSchema: {
      symbol: symbolArg,
      side: sideArg,
      leverage: z.number().positive().describe("1 up to the market's limit"),
      collateral_usdc: z.number().positive().default(100),
    },
    annotations: READ,
  },
  async ({ symbol, side, leverage, collateral_usdc }) => {
    const { m } = await market(symbol);
    const band = computeSmartBand(m.price, side === "long", leverage);
    return explain(m, side, leverage, collateral_usdc, band);
  }
);

function explain(m, side, leverage, collateralUsdc, band) {
  const isLong = side === "long";
  const maxBaseQty = (collateralUsdc * leverage) / m.price;
  const p = validateBandPreview({
    collateralUsdc,
    maxBaseQty,
    entryPrice: m.price,
    bandLow: band.bandLow,
    bandHigh: band.bandHigh,
    isLong,
    rebalanceFeeBps: m.rebalanceFeeBps,
    takerFeeBps: m.takerFeeBps,
    maxLeverage: m.maxLeverage,
  });
  const pct = (v) => `${(((v - m.price) / m.price) * 100).toFixed(1)}%`;
  return {
    symbol: m.symbol,
    side,
    price: m.price,
    collateralUsd: collateralUsdc,
    leverage,
    notionalUsd: round(p.notional),
    band: { low: band.bandLow, high: band.bandHigh, fromPrice: [pct(band.bandLow), pct(band.bandHigh)] },
    valid: p.valid,
    check: p.reason,
    worstCaseLossUsd: round(p.worstCaseLoss),
    solvencyLimitUsedPct: round(p.riskUsedPct, 1),
    normalPerpWouldLiquidateAt: round(p.hardLiqPrice, priceDigits(m.price)),
    whatHappens: isLong
      ? `Full size above ${px(band.bandHigh)}. Between ${px(band.bandHigh)} and ${px(band.bandLow)} the keeper shrinks it step by step; below ${px(band.bandLow)} it is flat, not liquidated. If price comes back it grows back to full size.`
      : `Full size below ${px(band.bandLow)}. Between ${px(band.bandLow)} and ${px(band.bandHigh)} the keeper shrinks it step by step; above ${px(band.bandHigh)} it is flat, not liquidated. If price comes back it grows back to full size.`,
  };
}

tool(
  "wickless_prepare_open",
  {
    title: "Wickless: prepare a band position",
    description:
      "Checks and simulates opening a band position without sending anything. Returns the trade summary and an order_id. " +
      "In wallet approval mode it also returns an approval link the person opens to sign in their own wallet. Leave the band out to use the suggested one.",
    inputSchema: {
      symbol: symbolArg,
      side: sideArg,
      collateral_usdc: z.number().positive(),
      leverage: z.number().positive(),
      band_low: z.number().positive().optional(),
      band_high: z.number().positive().optional(),
      slippage_bps: z.number().int().min(1).max(500).default(50),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ symbol, side, collateral_usdc, leverage, band_low, band_high, slippage_bps }) => {
    if (!ACCOUNT) throw new Error("No account: set WICKLESS_WALLET (approve in your wallet) or WICKLESS_AGENT_KEY");
    if ((band_low === undefined) !== (band_high === undefined)) throw new Error("Give both band_low and band_high, or neither");
    checkLimits(collateral_usdc, leverage);
    const { o, m } = await market(symbol);
    if (o.cluster === "mainnet-beta" && APPROVAL !== "wallet" && !ALLOW_MAINNET) throw new Error("This agent signs only off mainnet (set WICKLESS_ALLOW_MAINNET=1 to change that)");
    const band = band_low !== undefined ? { bandLow: band_low, bandHigh: band_high } : computeSmartBand(m.price, side === "long", leverage);
    const summary = explain(m, side, leverage, collateral_usdc, band);
    if (!summary.valid) throw new Error(summary.check);

    const params = { symbol: m.symbol, isLong: side === "long", collateralUsdc: collateral_usdc, leverage, bandLow: band.bandLow, bandHigh: band.bandHigh, slippageBps: slippage_bps };
    // The API simulates the transaction for this wallet, so a trade that would fail fails here.
    await api("/api/open", { ...params, wallet: ACCOUNT.toBase58() });
    const orderId = saveOrder({ kind: "open", params, summary, programId: o.programId, cluster: o.cluster });

    return {
      orderId,
      network: o.cluster,
      account: ACCOUNT.toBase58(),
      simulation: "passed",
      ...summary,
      next:
        APPROVAL === "wallet"
          ? { approve: "Open the link, connect the wallet below, check the ticket and press Open. Nothing is sent until you sign.", approvalUrl: appLink({ market: m.symbol, side, collateral: String(collateral_usdc), leverage: String(leverage), bandLow: String(band.bandLow), bandHigh: String(band.bandHigh) }), wallet: ACCOUNT.toBase58() }
          : { execute: `Call wickless_execute with order_id ${orderId} once the person has agreed${APPROVAL === "confirm" ? " (they will also be asked to approve)" : ""}.` },
    };
  }
);

tool(
  "wickless_prepare_close",
  {
    title: "Wickless: prepare closing a position",
    description: "Checks and simulates closing an open band position, returning the expected payout and an order_id (or, in wallet approval mode, an approval link).",
    inputSchema: { symbol: symbolArg, position_id: z.number().int().nonnegative() },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async ({ symbol, position_id }) => {
    if (!ACCOUNT) throw new Error("No account: set WICKLESS_WALLET or WICKLESS_AGENT_KEY");
    const sym = normalizeSymbol(symbol);
    const o = await overview(ACCOUNT);
    const p = o.positions.find((x) => x.symbol === sym && x.positionId === position_id && x.isOpen);
    if (!p) throw new Error(`No open ${sym} position #${position_id} for ${ACCOUNT.toBase58()}`);
    await api("/api/close", { wallet: ACCOUNT.toBase58(), symbol: sym, positionId: position_id });
    const summary = { symbol: sym, positionId: position_id, side: p.isLong ? "long" : "short", collateralUsd: round(p.collateralDeposited), expectedPayoutUsd: round(p.liveEquity), unrealizedPnlUsd: round(p.unrealizedPnl) };
    const orderId = saveOrder({ kind: "close", params: { symbol: sym, positionId: position_id }, summary, programId: o.programId, cluster: o.cluster });
    return {
      orderId,
      simulation: "passed",
      ...summary,
      next:
        APPROVAL === "wallet"
          ? { approve: "Open the link, connect your wallet, and press Close on the highlighted position.", approvalUrl: appLink({ market: sym, position: p.address }) }
          : { execute: `Call wickless_execute with order_id ${orderId} once the person has agreed.` },
    };
  }
);

if (APPROVAL !== "wallet") {
  tool(
    "wickless_execute",
    {
      title: "Wickless: sign and send a prepared trade",
      description:
        "Signs a prepared order with the agent's key and sends it. " +
        (APPROVAL === "confirm" ? "The person is asked to approve it first, in the assistant." : "Runs without asking, within the agent's limits.") +
        " Only use an order_id from wickless_prepare_open or wickless_prepare_close that the person asked for.",
      inputSchema: { order_id: z.string() },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    },
    async ({ order_id }) => {
      const order = orders.get(order_id);
      if (!order || Date.now() - order.createdAt > ORDER_TTL_MS) throw new Error(`Order ${order_id} is unknown or older than 15 minutes; prepare it again`);
      const s = order.summary;
      const message =
        order.kind === "open"
          ? `Open ${s.side.toUpperCase()} ${s.symbol}: ${usd(s.collateralUsd)} at ${s.leverage}x (${usd(s.notionalUsd)}). ` +
            `Band ${px(s.band.low)}–${px(s.band.high)}. Worst case ${usd(s.worstCaseLossUsd)}; a normal perp would liquidate at ${px(s.normalPerpWouldLiquidateAt)}. Network: ${order.cluster}.`
          : `Close ${s.side.toUpperCase()} ${s.symbol} #${s.positionId}: about ${usd(s.expectedPayoutUsd)} back (PnL ${usd(s.unrealizedPnlUsd)}). Network: ${order.cluster}.`;

      if (order.kind === "open") checkLimits(order.params.collateralUsdc, order.params.leverage);
      if (!(await askPerson(message))) return { orderId: order_id, status: "not approved", sent: false };
      orders.delete(order_id);

      const built =
        order.kind === "open"
          ? await api("/api/open", { ...order.params, wallet: AGENT_KEY.publicKey.toBase58() })
          : await api("/api/close", { ...order.params, wallet: AGENT_KEY.publicKey.toBase58() });
      const signature = await signAndSubmit(built.transaction, order.programId);
      if (order.kind === "open") sessionCollateral += order.params.collateralUsdc;
      return {
        orderId: order_id,
        status: "confirmed",
        did: message,
        positionId: built.positionId,
        signature,
        explorer: explorer(signature, order.cluster),
        appView: appLink({ market: order.params.symbol }),
      };
    }
  );
}

tool(
  "wickless_get_test_funds",
  {
    title: "Wickless: test funds (devnet)",
    description: "Sends test USDC (and a little SOL for fees if the account has almost none) to the agent's account. Devnet only.",
    inputSchema: { amount_usdc: z.number().positive().max(50_000).default(1_000) },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  },
  async ({ amount_usdc }) => {
    if (!ACCOUNT) throw new Error("No account: set WICKLESS_WALLET or WICKLESS_AGENT_KEY");
    const res = await api("/api/faucet", { wallet: ACCOUNT.toBase58(), amountUsdc: amount_usdc });
    const { ok: _ok, ...rest } = res;
    return { account: ACCOUNT.toBase58(), ...rest };
  }
);

await mcp.connect(new StdioServerTransport());
process.stderr.write(`wickless-agent: ${API}, approval=${APPROVAL}, account=${ACCOUNT?.toBase58() ?? "none"}\n`);
