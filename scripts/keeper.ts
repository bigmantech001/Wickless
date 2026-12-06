// Wickless keeper: keeps oracle prices fresh and band positions on their ramps.
//
//   npm run keeper -- [--url URL] [--keypair PATH] [--once] [--dry-run] [--interval SECS]
//                     [--markets SOL-PERP,BTC-PERP] [--rebalance-bps N] [--batch N] [--priority-fee MICROLAMPORTS]
//
// Each pass, per market:
//   1. Pyth markets: if the sponsored feed is older than half the market's max price age, push the
//      latest Hermes update into it (Pyth push oracle, shard 0).
//   2. Rebalance every open position whose band weight changed since its last mark, or whose
//      mark moved at least --rebalance-bps (default 10). Pyth markets put sync_price first in each
//      transaction so the rebalance uses the fresh oracle price.
//   3. Settle positions with no equity left (settle_empty_position) so their collateral returns to LPs.
// Rebalancing is permissionless; the keeper key only pays fees. One failure never stops the loop.
// The app's WICK-DEMO replay market is skipped unless named in --markets.
import { PublicKey, type TransactionInstruction } from "@solana/web3.js";
import {
  POSITION_MARKET_OFFSET,
  bandWeightBps,
  big,
  configPda,
  displayUrl,
  equityAtMicro,
  errorReason,
  feedIdHex,
  flagNumber,
  flagString,
  isPyth,
  log,
  nowSecs,
  parseArgs,
  pushPythUpdates,
  readPythPrice,
  sendIxs,
  setup,
  toUi,
  type Env,
  type MarketAccount,
  type PositionAccount,
} from "./lib/common";
import { REPLAY_MARKET } from "../app/src/lib/market-specs";

const args = parseArgs(process.argv.slice(2));
if (args.flags.help) {
  console.log(
    "Usage: npm run keeper -- [--url URL] [--keypair PATH] [--once] [--dry-run] [--interval SECS] [--markets A,B] [--rebalance-bps N] [--batch N] [--priority-fee N]"
  );
  process.exit(0);
}
const env: Env = setup(args);
const DRY = args.flags["dry-run"] === true;
const ONCE = args.flags.once === true;
const INTERVAL_MS = (flagNumber(args, "interval") ?? 5) * 1000;
const REBALANCE_BPS = BigInt(flagNumber(args, "rebalance-bps") ?? 10);
const BATCH = Math.max(1, Math.min(10, flagNumber(args, "batch") ?? 6));
const PRIORITY_FEE = flagNumber(args, "priority-fee") ?? (env.cluster === "localnet" ? 0 : 20_000);
const MARKETS = flagString(args, "markets")?.split(",").map((s) => s.trim()).filter(Boolean);
/** Conservative per-instruction compute for sizing the budget. */
const CU_PER_REBALANCE = 45_000;
const CU_SYNC = 25_000;

const fmt = (v: bigint) => toUi(v).toLocaleString("en-US", { maximumFractionDigits: 6 });

interface Open {
  key: PublicKey;
  pos: PositionAccount;
}

function needsRebalance(p: PositionAccount, price: bigint): boolean {
  const last = big(p.lastMarkPrice);
  if (price === last) return false;
  const low = big(p.bandLow);
  const high = big(p.bandHigh);
  if (bandWeightBps(price, low, high, p.isLong) !== bandWeightBps(last, low, high, p.isLong)) return true;
  const move = price > last ? price - last : last - price;
  return last === BigInt(0) || (move * BigInt(10_000)) / last >= REBALANCE_BPS;
}

/** Sends [sync?, ...ixs] in one tx; if that fails, retries each ix on its own so one bad position can't block the rest. */
async function sendBatch(label: string, sync: TransactionInstruction | null, ixs: { ix: TransactionInstruction; id: string }[]) {
  const units = (sync ? CU_SYNC : 0) + CU_PER_REBALANCE * ixs.length + 10_000;
  try {
    const sig = await sendIxs(env.connection, env.signer, [...(sync ? [sync] : []), ...ixs.map((i) => i.ix)], {
      computeUnits: units,
      priorityFeeMicroLamports: PRIORITY_FEE,
    });
    log(`${label} ${ixs.map((i) => i.id).join(" ")} ok ${sig}`);
    return ixs.length;
  } catch (err) {
    if (ixs.length === 1) {
      const reason = errorReason(err);
      log(`${label} ${ixs[0].id} ${/No rebalance needed/i.test(reason) ? "skipped: already at the current mark" : `failed: ${reason}`}`);
      return 0;
    }
    log(`${label} batch of ${ixs.length} failed (${errorReason(err)}); retrying one by one`);
    let ok = 0;
    for (const item of ixs) ok += await sendBatch(label, sync, [item]);
    return ok;
  }
}

async function refreshStaleFeeds(markets: { publicKey: PublicKey; account: MarketAccount }[]) {
  const pyth = markets.filter((m) => isPyth(m.account));
  if (pyth.length === 0) return;
  const infos = await env.connection.getMultipleAccountsInfo(pyth.map((m) => m.account.oracle));
  const now = nowSecs();
  const stale = new Map<string, string>(); // feed id → symbol(s)
  pyth.forEach((m, i) => {
    const p = readPythPrice(infos[i]?.data, m.account.pythFeedId);
    const age = p ? now - p.publishTime : Infinity;
    if (age > m.account.maxPriceAgeSecs / 2) {
      const id = feedIdHex(m.account.pythFeedId);
      stale.set(id, [stale.get(id), `${m.account.symbol}(${Number.isFinite(age) ? `${age}s` : "unreadable"})`].filter(Boolean).join(","));
    }
  });
  if (stale.size === 0) return;
  const names = [...stale.values()].join(" ");
  if (DRY) {
    log(`[dry-run] would push Pyth updates for ${names}`);
    return;
  }
  if (env.cluster === "localnet") {
    log(`Pyth feeds stale on localnet (${names}); the push oracle isn't deployed here — restart the validator for a fresh fixture`);
    return;
  }
  try {
    const sigs = await pushPythUpdates(env.connection, env.signer, [...stale.keys()], PRIORITY_FEE);
    log(`pyth-push ${names} ok in ${sigs.length} tx(s), last ${sigs[sigs.length - 1]}`);
  } catch (err) {
    log(`pyth-push ${names} failed: ${errorReason(err)}`);
  }
}

async function crankMarket(key: PublicKey, m: MarketAccount) {
  const { program, connection } = env;
  const pyth = isPyth(m);
  const tag = `[${m.symbol}]`;

  // The price the next transaction will settle at.
  let price = big(m.markPrice);
  if (pyth) {
    const oracle = readPythPrice((await connection.getAccountInfo(m.oracle))?.data, m.pythFeedId);
    if (!oracle) {
      log(`${tag} oracle ${m.oracle.toBase58()} unreadable; skipping`);
      return;
    }
    const age = nowSecs() - oracle.publishTime;
    if (age > m.maxPriceAgeSecs) {
      log(`${tag} oracle is ${age}s old (max ${m.maxPriceAgeSecs}s); skipping until it refreshes`);
      return;
    }
    const confBps = oracle.price > BigInt(0) ? (oracle.conf * BigInt(10_000)) / oracle.price : BigInt(0);
    if (confBps > BigInt(m.maxConfBps)) {
      log(`${tag} oracle confidence ${confBps} bps exceeds ${m.maxConfBps} bps; sync would be skipped on-chain, using stored mark`);
    } else if (oracle.publishTime > Number(m.lastUpdateTs)) {
      price = oracle.price;
    }
  }

  const all = await program.account.bandPosition.all([{ memcmp: { offset: POSITION_MARKET_OFFSET, bytes: key.toBase58() } }]);
  const open: Open[] = all.filter((p) => p.account.isOpen).map((p) => ({ key: p.publicKey, pos: p.account }));
  if (open.length === 0) return;

  const empty = open.filter((o) => equityAtMicro(o.pos, price) === BigInt(0));
  const emptyKeys = new Set(empty.map((o) => o.key.toBase58()));
  const toRebalance = open.filter((o) => !emptyKeys.has(o.key.toBase58()) && needsRebalance(o.pos, price));
  if (toRebalance.length === 0 && empty.length === 0) return;

  const id = (o: Open) => `#${o.pos.positionId.toString()}`;
  if (DRY) {
    for (const o of toRebalance) {
      const w0 = bandWeightBps(big(o.pos.lastMarkPrice), big(o.pos.bandLow), big(o.pos.bandHigh), o.pos.isLong);
      const w1 = bandWeightBps(price, big(o.pos.bandLow), big(o.pos.bandHigh), o.pos.isLong);
      log(`${tag} [dry-run] would rebalance ${id(o)} ${o.pos.isLong ? "long" : "short"} mark ${fmt(big(o.pos.lastMarkPrice))} -> ${fmt(price)}, weight ${w0 / 100}% -> ${w1 / 100}%`);
    }
    for (const o of empty) log(`${tag} [dry-run] would settle empty ${id(o)}`);
    return;
  }

  const sync = pyth ? await program.methods.syncPrice().accountsStrict({ market: key, oracle: m.oracle }).instruction() : null;
  const keeper = env.signer.publicKey;

  let rebalanced = 0;
  for (let i = 0; i < toRebalance.length; i += BATCH) {
    const chunk = toRebalance.slice(i, i + BATCH);
    const ixs = await Promise.all(
      chunk.map(async (o) => ({
        id: id(o),
        ix: await program.methods.rebalanceBand().accountsStrict({ keeper, market: key, position: o.key }).instruction(),
      }))
    );
    rebalanced += await sendBatch(`${tag} rebalance`, sync, ixs);
  }

  // Positions a rebalance just emptied, plus those already empty at this price.
  const touched = toRebalance.length ? await program.account.bandPosition.fetchMultiple(toRebalance.map((o) => o.key)) : [];
  const nowEmpty = toRebalance.filter((o, i) => {
    const p = touched[i];
    return p && p.isOpen && big(p.equity) === BigInt(0);
  });
  const settle = [...empty, ...nowEmpty];
  let settled = 0;
  for (let i = 0; i < settle.length; i += BATCH) {
    const chunk = settle.slice(i, i + BATCH);
    const ixs = await Promise.all(
      chunk.map(async (o) => ({
        id: id(o),
        ix: await program.methods.settleEmptyPosition().accountsStrict({ keeper, market: key, position: o.key }).instruction(),
      }))
    );
    settled += await sendBatch(`${tag} settle-empty`, sync, ixs);
  }
  if (toRebalance.length || settle.length) {
    log(`${tag} pass: ${rebalanced}/${toRebalance.length} rebalanced, ${settled}/${settle.length} settled at ${fmt(price)}`);
  }
}

async function pass() {
  const config = await env.program.account.protocolConfig.fetchNullable(configPda());
  if (!config) {
    log("protocol config not initialized; nothing to keep");
    return;
  }
  // The app's wick replay drives its own isolated market step by step; leave it alone unless asked.
  const markets = (await env.program.account.perpMarket.all()).filter((m) =>
    MARKETS ? MARKETS.includes(m.account.symbol) : m.account.symbol !== REPLAY_MARKET
  );
  if (markets.length === 0) {
    log(MARKETS ? `no markets match ${MARKETS.join(",")}` : "no markets yet");
    return;
  }
  await refreshStaleFeeds(markets);
  for (const { publicKey, account } of markets) {
    try {
      await crankMarket(publicKey, account);
    } catch (err) {
      log(`[${account.symbol}] pass failed: ${errorReason(err)}`);
    }
  }
}

async function main() {
  const balance = (await env.connection.getBalance(env.signer.publicKey)) / 1e9;
  log(
    `keeper ${env.signer.publicKey.toBase58()} (${balance} SOL) on ${env.cluster} ${displayUrl(env.url)}` +
      `${DRY ? " [dry-run]" : ""} · threshold ${REBALANCE_BPS} bps · batch ${BATCH} · priority ${PRIORITY_FEE} µlamports`
  );
  if (!DRY && balance < 0.05 && env.cluster !== "localnet") log("warning: keeper balance is low");
  for (;;) {
    const started = Date.now();
    try {
      await pass();
    } catch (err) {
      log(`pass failed: ${errorReason(err)}`);
    }
    if (ONCE) return;
    await new Promise((r) => setTimeout(r, Math.max(250, INTERVAL_MS - (Date.now() - started))));
  }
}

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    if (stopping) process.exit(1);
    stopping = true;
    log(`received ${sig}, exiting`);
    process.exit(0);
  });
}

main().catch((err) => {
  log(`fatal: ${errorReason(err)}`);
  process.exit(1);
});
