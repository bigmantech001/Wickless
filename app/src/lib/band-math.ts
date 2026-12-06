// Client-side mirrors of the program's math (programs/wickless/src/math.rs), used for previews
// and the read model. The program is the source of truth; these only avoid failed transactions.

export const MAX_BAND_RISK = 0.92;
export const MIN_BAND_WIDTH = 0.005;

/** Band weight w(P) in percent, 0–100. */
export function computeBandWeightPct(markPrice: number, bandLow: number, bandHigh: number, isLong: boolean): number {
  if (bandHigh <= bandLow || bandLow <= 0) return 0;
  if (isLong) {
    if (markPrice >= bandHigh) return 100;
    if (markPrice <= bandLow) return 0;
    return ((markPrice - bandLow) / (bandHigh - bandLow)) * 100;
  }
  if (markPrice <= bandLow) return 100;
  if (markPrice >= bandHigh) return 0;
  return ((bandHigh - markPrice) / (bandHigh - bandLow)) * 100;
}

/** A default band comfortably inside the solvency limit for the leverage. */
export function computeSmartBand(markPrice: number, isLong: boolean, leverage: number): { bandLow: number; bandHigh: number } {
  if (!markPrice || markPrice <= 0) return { bandLow: 0, bandHigh: 0 };
  const maxSafeMove = Math.min(0.45, 0.78 / Math.max(1, leverage));
  const digits = priceDigits(markPrice);
  const round = (v: number) => Number(v.toFixed(digits));
  if (isLong) {
    return {
      bandLow: Math.max(10 ** -digits, round(markPrice * (1 - maxSafeMove * 1.15))),
      bandHigh: round(markPrice * (1 - maxSafeMove * 0.55)),
    };
  }
  return {
    bandLow: round(markPrice * (1 + maxSafeMove * 0.55)),
    bandHigh: round(markPrice * (1 + maxSafeMove * 1.15)),
  };
}

export interface BandPreview {
  valid: boolean;
  reason: string;
  leverage: number;
  notional: number;
  /** Worst-case loss if price runs continuously through the whole band, fees included. */
  worstCaseLoss: number;
  maxAllowedLoss: number;
  /** worstCaseLoss / maxAllowedLoss, in percent. */
  riskUsedPct: number;
  /** Where a standard perp with 5% maintenance margin would liquidate. */
  hardLiqPrice: number;
  takerFee: number;
}

export function validateBandPreview(p: {
  collateralUsdc: number;
  maxBaseQty: number;
  entryPrice: number;
  bandLow: number;
  bandHigh: number;
  isLong: boolean;
  rebalanceFeeBps: number;
  takerFeeBps?: number;
  maxLeverage?: number;
}): BandPreview {
  const { collateralUsdc, maxBaseQty, entryPrice, bandLow, bandHigh, isLong } = p;
  const takerFeeBps = p.takerFeeBps ?? 0;
  const notional = maxBaseQty * entryPrice;
  const leverage = collateralUsdc > 0 ? notional / collateralUsdc : 0;
  const hardBudget = Math.max(0, collateralUsdc - notional * 0.05);
  const hardLiqPrice =
    maxBaseQty > 0
      ? isLong
        ? Math.max(0, entryPrice - hardBudget / maxBaseQty)
        : entryPrice + hardBudget / maxBaseQty
      : entryPrice;
  const maxAllowedLoss = collateralUsdc * MAX_BAND_RISK;
  const takerFee = (notional * takerFeeBps) / 10_000;
  const base = { leverage, notional, maxAllowedLoss, hardLiqPrice, takerFee };
  const fail = (reason: string): BandPreview => ({ ...base, valid: false, reason, worstCaseLoss: 0, riskUsedPct: 100 });

  if (collateralUsdc <= 0 || maxBaseQty <= 0) return fail("Enter collateral and leverage");
  if (p.maxLeverage && leverage > p.maxLeverage + 1e-9) return fail(`Leverage above the ${p.maxLeverage}x market limit`);
  if (bandHigh <= bandLow || bandLow <= 0 || entryPrice <= 0) return fail("Band low must be below band high");
  if (isLong && bandHigh > entryPrice) return fail("A long's band must sit below the entry price");
  if (!isLong && bandLow < entryPrice) return fail("A short's band must sit above the entry price");
  if ((bandHigh - bandLow) / entryPrice < MIN_BAND_WIDTH) return fail("Band must be at least 0.5% wide");

  const width = bandHigh - bandLow;
  const move = isLong ? entryPrice - bandHigh + width / 2 : bandLow - entryPrice + width / 2;
  const feeBudgetBps = p.rebalanceFeeBps + 2 * takerFeeBps;
  const worstCaseLoss = maxBaseQty * move + (maxBaseQty * bandHigh * feeBudgetBps) / 10_000;
  const riskUsedPct = maxAllowedLoss > 0 ? (worstCaseLoss / maxAllowedLoss) * 100 : 100;
  const valid = worstCaseLoss <= maxAllowedLoss;
  return {
    ...base,
    valid,
    reason: valid ? "Worst case stays within 92% of collateral" : "Band too deep for this leverage. Move it closer to entry or lower leverage",
    worstCaseLoss,
    riskUsedPct,
  };
}

/** LP pool value at `price` (mirror of compute_lp_value). */
export function computeLpValue(m: {
  totalLpCollateral: number;
  totalOpenCollateral: number;
  totalOpenEquity: number;
  longQty: number;
  shortQty: number;
  longSettledNotional: number;
  shortSettledNotional: number;
  price: number;
}): number {
  const unsettled = (m.longQty * m.price - m.longSettledNotional) + (m.shortSettledNotional - m.shortQty * m.price);
  const cash = m.totalLpCollateral + m.totalOpenCollateral;
  return Math.max(0, Math.min(cash, cash - m.totalOpenEquity - unsettled));
}

// --- formatting ---------------------------------------------------------------

export function priceDigits(price: number): number {
  if (price >= 1_000) return 0;
  if (price >= 10) return 2;
  if (price >= 1) return 3;
  return 4;
}

export function formatPrice(price: number): string {
  const d = priceDigits(price);
  return price.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** Whole amounts print without cents ($2,500); anything else always shows two decimals ($398.40). */
export function formatUsd(value: number, maxDigits = 2): string {
  const abs = Math.abs(value);
  const sign = value < 0 && abs >= 0.005 ? "-" : "";
  const digits = Math.abs(abs - Math.round(abs)) < 0.005 ? 0 : maxDigits;
  return `${sign}$${abs.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function formatCompactUsd(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  return formatUsd(value, 2);
}

export function formatSignedUsd(value: number): string {
  if (Math.abs(value) < 0.005) return "$0.00";
  return `${value > 0 ? "+" : "-"}$${Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatQty(qty: number): string {
  const d = qty >= 1_000 ? 0 : qty >= 1 ? 3 : 4;
  return qty.toLocaleString("en-US", { maximumFractionDigits: d });
}

export function shortAddress(address: string): string {
  return address.length > 10 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

export function formatAge(secs: number): string {
  if (secs < 60) return `${Math.max(0, Math.round(secs))}s`;
  if (secs < 3_600) return `${Math.round(secs / 60)}m`;
  return `${Math.round(secs / 3_600)}h`;
}
