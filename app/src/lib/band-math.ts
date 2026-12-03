export function computeBandWeightPct(
  markPrice: number,
  bandLow: number,
  bandHigh: number,
  isLong: boolean
): number {
  if (bandHigh <= bandLow || bandLow <= 0) return 0;
  if (isLong) {
    if (markPrice >= bandHigh) return 100;
    if (markPrice <= bandLow) return 0;
    return ((markPrice - bandLow) / (bandHigh - bandLow)) * 100;
  } else {
    if (markPrice <= bandLow) return 100;
    if (markPrice >= bandHigh) return 0;
    return ((bandHigh - markPrice) / (bandHigh - bandLow)) * 100;
  }
}

/**
 * A default protection band that sits inside the on-chain 92% solvency limit for the given leverage.
 * Long bands sit below the mark, short bands above it.
 */
export function computeSmartBand(
  markPrice: number,
  isLong: boolean,
  leverage: number
): { bandLow: number; bandHigh: number } {
  if (!markPrice || markPrice <= 0) return { bandLow: 0, bandHigh: 0 };
  const maxSafeMoveFrac = Math.min(0.45, 0.78 / Math.max(1, leverage));
  const decimals = markPrice < 10 ? 3 : markPrice > 1000 ? 0 : 2;
  const round = (v: number) => Number(v.toFixed(decimals));
  if (isLong) {
    return {
      bandLow: Math.max(0.01, round(markPrice * (1 - maxSafeMoveFrac * 1.15))),
      bandHigh: round(markPrice * (1 - maxSafeMoveFrac * 0.55)),
    };
  }
  return {
    bandLow: round(markPrice * (1 + maxSafeMoveFrac * 0.55)),
    bandHigh: round(markPrice * (1 + maxSafeMoveFrac * 1.15)),
  };
}

export function formatUsd(value: number, maxDigits = 2): string {
  return `$${value.toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDigits,
  })}`;
}

export function priceDigits(price: number): number {
  return price < 10 ? 3 : 2;
}

export function shortAddress(address: string): string {
  return address.length > 10 ? `${address.slice(0, 4)}…${address.slice(-4)}` : address;
}

export function validateBandPreview(params: {
  collateralUsdc: number;
  maxBaseQty: number;
  entryPrice: number;
  bandLow: number;
  bandHigh: number;
  isLong: boolean;
  rebalanceFeeBps: number;
}) {
  const {
    collateralUsdc,
    maxBaseQty,
    entryPrice,
    bandLow,
    bandHigh,
    isLong,
    rebalanceFeeBps,
  } = params;

  const notional = maxBaseQty * entryPrice;
  const leverage = collateralUsdc > 0 ? notional / collateralUsdc : 0;

  // Hard Perp liquidation comparison (5% maintenance margin on notional)
  const hardMaintMargin = notional * 0.05;
  const hardLossBudget = Math.max(0, collateralUsdc - hardMaintMargin);
  const hardLiqPrice =
    maxBaseQty > 0
      ? isLong
        ? Math.max(0.01, entryPrice - hardLossBudget / maxBaseQty)
        : entryPrice + hardLossBudget / maxBaseQty
      : entryPrice;

  if (bandHigh <= bandLow || bandLow <= 0 || entryPrice <= 0) {
    return {
      valid: false,
      reason: "Invalid band prices",
      worstCaseLoss: 0,
      maxAllowedLoss: collateralUsdc * 0.92,
      utilizationPct: 100,
      hardLiqPrice,
      leverage,
    };
  }

  if (isLong && bandHigh > entryPrice) {
    return {
      valid: false,
      reason: "Long P_high must be <= entry price",
      worstCaseLoss: 0,
      maxAllowedLoss: collateralUsdc * 0.92,
      utilizationPct: 100,
      hardLiqPrice,
      leverage,
    };
  }
  if (!isLong && bandLow < entryPrice) {
    return {
      valid: false,
      reason: "Short P_low must be >= entry price",
      worstCaseLoss: 0,
      maxAllowedLoss: collateralUsdc * 0.92,
      utilizationPct: 100,
      hardLiqPrice,
      leverage,
    };
  }

  const bandWidth = bandHigh - bandLow;
  const effectiveMove = isLong
    ? entryPrice - bandHigh + bandWidth / 2
    : bandLow - entryPrice + bandWidth / 2;
  const worstPriceLoss = maxBaseQty * effectiveMove;
  const maxBandFees = (maxBaseQty * bandHigh * rebalanceFeeBps) / 10_000;
  const worstCaseLoss = worstPriceLoss + maxBandFees;
  const maxAllowedLoss = collateralUsdc * 0.92;
  const utilizationPct =
    maxAllowedLoss > 0 ? (worstCaseLoss / maxAllowedLoss) * 100 : 100;
  const valid = worstCaseLoss <= maxAllowedLoss && collateralUsdc > 0 && maxBaseQty > 0;

  return {
    valid,
    reason: valid
      ? "Mathematically solvent (<= 92% collateral buffer)"
      : "Band too deep for leverage — raise band or lower leverage",
    worstCaseLoss,
    maxAllowedLoss,
    utilizationPct,
    hardLiqPrice,
    leverage,
  };
}
