// Copy of the band helpers in app/src/lib/band-math.ts (which mirrors programs/wickless/src/math.rs),
// so this package runs on its own. The program is the source of truth; these only explain a trade
// before it is built, and the Wickless API simulates every transaction anyway.

export const MAX_BAND_RISK = 0.92;
export const MIN_BAND_WIDTH = 0.005;

export function priceDigits(price) {
  if (price >= 1_000) return 0;
  if (price >= 10) return 2;
  if (price >= 1) return 3;
  return 4;
}

/** The app's default band: comfortably inside the solvency limit for the leverage. */
export function computeSmartBand(markPrice, isLong, leverage) {
  if (!markPrice || markPrice <= 0) return { bandLow: 0, bandHigh: 0 };
  const maxSafeMove = Math.min(0.45, 0.78 / Math.max(1, leverage));
  const digits = priceDigits(markPrice);
  const round = (v) => Number(v.toFixed(digits));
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

/** Worst-case loss through the whole band against the 92% solvency limit, plus where a normal perp would liquidate. */
export function validateBandPreview({ collateralUsdc, maxBaseQty, entryPrice, bandLow, bandHigh, isLong, rebalanceFeeBps, takerFeeBps = 0, maxLeverage }) {
  const notional = maxBaseQty * entryPrice;
  const leverage = collateralUsdc > 0 ? notional / collateralUsdc : 0;
  const hardBudget = Math.max(0, collateralUsdc - notional * 0.05);
  const hardLiqPrice =
    maxBaseQty > 0 ? (isLong ? Math.max(0, entryPrice - hardBudget / maxBaseQty) : entryPrice + hardBudget / maxBaseQty) : entryPrice;
  const maxAllowedLoss = collateralUsdc * MAX_BAND_RISK;
  const takerFee = (notional * takerFeeBps) / 10_000;
  const base = { leverage, notional, maxAllowedLoss, hardLiqPrice, takerFee };
  const fail = (reason) => ({ ...base, valid: false, reason, worstCaseLoss: 0, riskUsedPct: 100 });

  if (collateralUsdc <= 0 || maxBaseQty <= 0) return fail("Collateral and leverage must be above zero");
  if (maxLeverage && leverage > maxLeverage + 1e-9) return fail(`Leverage above the ${maxLeverage}x market limit`);
  if (bandHigh <= bandLow || bandLow <= 0 || entryPrice <= 0) return fail("Band low must be below band high");
  if (isLong && bandHigh > entryPrice) return fail("A long's band must sit below the entry price");
  if (!isLong && bandLow < entryPrice) return fail("A short's band must sit above the entry price");
  if ((bandHigh - bandLow) / entryPrice < MIN_BAND_WIDTH) return fail("Band must be at least 0.5% wide");

  const width = bandHigh - bandLow;
  const move = isLong ? entryPrice - bandHigh + width / 2 : bandLow - entryPrice + width / 2;
  const feeBudgetBps = rebalanceFeeBps + 2 * takerFeeBps;
  const worstCaseLoss = maxBaseQty * move + (maxBaseQty * bandHigh * feeBudgetBps) / 10_000;
  const riskUsedPct = maxAllowedLoss > 0 ? (worstCaseLoss / maxAllowedLoss) * 100 : 100;
  const valid = worstCaseLoss <= maxAllowedLoss;
  return {
    ...base,
    valid,
    reason: valid ? "Worst case stays within 92% of collateral" : "Band too deep for this leverage: move it closer to entry or lower the leverage",
    worstCaseLoss,
    riskUsedPct,
  };
}
