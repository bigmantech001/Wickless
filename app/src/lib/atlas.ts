import { validateBandPreview, type BandPreview } from "./band-math";

/** One historical window: 1-minute candles around a crash low (long side) or a squeeze high (short side). */
export interface AtlasEvent {
  id: string;
  date: string;
  kind: "crash" | "squeeze";
  /** The day's open-to-extreme move, in percent. */
  dayMovePct: number;
  /** Open time of the first candle, ms. */
  t0: number;
  o: number[];
  h: number[];
  l: number[];
  c: number[];
}

export interface AtlasData {
  source: string;
  fetchedAt: string;
  windowMinutes: number;
  events: AtlasEvent[];
}

export interface AtlasParams {
  leverage: number;
  /** Band edge nearest entry, % away from entry. */
  nearPct: number;
  /** Band edge furthest from entry, % away from entry. */
  farPct: number;
  collateral: number;
  takerFeeBps: number;
  rebalanceFeeBps: number;
  /** Keepers rebalance each time price moves this far, in percent (within a candle too). */
  keeperStepPct: number;
}

export const ATLAS_DEFAULTS: AtlasParams = {
  leverage: 5,
  nearPct: 10,
  farPct: 18,
  collateral: 1_000,
  takerFeeBps: 10,
  rebalanceFeeBps: 15,
  keeperStepPct: 0.5,
};

export interface AtlasResult {
  isLong: boolean;
  entry: number;
  exit: number;
  extreme: number;
  extremeIdx: number;
  bandLow: number;
  bandHigh: number;
  preview: BandPreview;
  /** Standard perp, 5% maintenance margin on entry notional: liquidated on any 1-minute high/low through the price. */
  std: { liquidated: boolean; liqIdx: number; final: number; series: number[] };
  /** Wickless band position, rebalanced every keeperStepPct of price movement along each candle's path. */
  wl: { final: number; minWeight: number; rebalances: number; fees: number; series: number[]; weights: number[] };
}

export function bandFor(entry: number, isLong: boolean, nearPct: number, farPct: number) {
  const near = isLong ? entry * (1 - nearPct / 100) : entry * (1 + nearPct / 100);
  const far = isLong ? entry * (1 - farPct / 100) : entry * (1 + farPct / 100);
  return { bandLow: Math.min(near, far), bandHigh: Math.max(near, far) };
}

/**
 * Replays one window. Entry at the first candle's open, exit at the last candle's close.
 * The Wickless side follows the program's rules: size = w(P) x full size, PnL settled at each
 * rebalance, a rebalance fee on the size changed, taker fees on open and close, equity floored at
 * zero. Each candle is walked open → high → low → close (open → low → high → close for green
 * candles), with a rebalance every keeperStepPct of movement and at each extreme, so the loss is
 * realised at the worst print of the minute.
 */
export function backtest(ev: AtlasEvent, p: AtlasParams): AtlasResult {
  const isLong = ev.kind === "crash";
  const dir = isLong ? 1 : -1;
  const n = ev.c.length;
  const entry = ev.o[0];
  const exit = ev.c[n - 1];
  const qtyMax = (p.collateral * p.leverage) / entry;
  const { bandLow, bandHigh } = bandFor(entry, isLong, p.nearPct, p.farPct);
  const preview = validateBandPreview({
    collateralUsdc: p.collateral,
    maxBaseQty: qtyMax,
    entryPrice: entry,
    bandLow,
    bandHigh,
    isLong,
    rebalanceFeeBps: p.rebalanceFeeBps,
    takerFeeBps: p.takerFeeBps,
  });
  const w = (price: number) => {
    const raw = (price - bandLow) / (bandHigh - bandLow);
    const x = isLong ? raw : 1 - raw;
    return Math.min(1, Math.max(0, x));
  };
  const taker = (notional: number) => (notional * p.takerFeeBps) / 10_000;

  // Standard perp.
  const hardLiq = preview.hardLiqPrice;
  const stdSeries: number[] = [];
  let liqIdx = -1;
  const stdEquity0 = p.collateral - taker(qtyMax * entry);
  for (let i = 0; i < n; i++) {
    const worst = isLong ? ev.l[i] : ev.h[i];
    if (liqIdx < 0 && (isLong ? worst <= hardLiq : worst >= hardLiq)) liqIdx = i;
    stdSeries.push(liqIdx >= 0 ? 0 : Math.max(0, stdEquity0 + dir * qtyMax * (ev.c[i] - entry)));
  }
  const stdFinal = liqIdx >= 0 ? 0 : Math.max(0, stdEquity0 + dir * qtyMax * (exit - entry) - taker(qtyMax * exit));

  // Wickless.
  let equity = p.collateral - taker(qtyMax * entry);
  let qty = qtyMax * w(entry);
  let last = entry;
  let fees = 0;
  let rebalances = 0;
  let minWeight = w(entry);
  const wlSeries: number[] = [];
  const weights: number[] = [];
  let extremeIdx = 0;
  for (let i = 0; i < n; i++) {
    const down = ev.c[i] < ev.o[i];
    const path = down ? [ev.o[i], ev.h[i], ev.l[i], ev.c[i]] : [ev.o[i], ev.l[i], ev.h[i], ev.c[i]];
    const pts: number[] = [];
    for (let k = 1; k < path.length; k++) {
      const a = path[k - 1];
      const b = path[k];
      const steps = Math.max(1, Math.ceil(Math.abs(b - a) / (a * (p.keeperStepPct / 100))));
      for (let j = 1; j <= steps; j++) pts.push(a + ((b - a) * j) / steps);
    }
    for (const price of pts) {
      if (equity <= 0) break;
      equity = Math.max(0, equity + dir * qty * (price - last));
      const target = equity > 0 ? qtyMax * w(price) : 0;
      if (Math.abs(target - qty) > 1e-9) {
        const fee = (Math.abs(target - qty) * price * p.rebalanceFeeBps) / 10_000;
        equity = Math.max(0, equity - fee);
        fees += fee;
        rebalances++;
      }
      qty = equity > 0 ? target : 0;
      last = price;
      minWeight = Math.min(minWeight, w(price));
    }
    wlSeries.push(equity);
    weights.push(equity > 0 ? qty / qtyMax : 0);
    if (isLong ? ev.l[i] < ev.l[extremeIdx] : ev.h[i] > ev.h[extremeIdx]) extremeIdx = i;
  }
  if (equity > 0) {
    equity = Math.max(0, equity + dir * qty * (exit - last) - taker(qty * exit));
  }

  return {
    isLong,
    entry,
    exit,
    extreme: isLong ? ev.l[extremeIdx] : ev.h[extremeIdx],
    extremeIdx,
    bandLow,
    bandHigh,
    preview,
    std: { liquidated: liqIdx >= 0, liqIdx, final: stdFinal, series: stdSeries },
    wl: { final: equity, minWeight, rebalances, fees, series: wlSeries, weights },
  };
}

export interface AtlasSummary {
  events: number;
  stdLiquidated: number;
  wlBetter: number;
  avgStdKeptPct: number;
  avgWlKeptPct: number;
}

export function summarize(results: AtlasResult[], collateral: number): AtlasSummary {
  const n = results.length || 1;
  return {
    events: results.length,
    stdLiquidated: results.filter((r) => r.std.liquidated).length,
    wlBetter: results.filter((r) => r.wl.final > r.std.final + 0.005).length,
    avgStdKeptPct: (results.reduce((s, r) => s + r.std.final, 0) / n / collateral) * 100,
    avgWlKeptPct: (results.reduce((s, r) => s + r.wl.final, 0) / n / collateral) * 100,
  };
}
