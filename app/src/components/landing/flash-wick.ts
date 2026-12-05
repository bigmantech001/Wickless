/**
 * The flash wick the landing hero plays: a 5x long at $200 with a $164–180 band, computed with
 * the program's rules (size follows w(P), a rebalance fee on every resize), next to a standard
 * perp with 5% maintenance margin on the same $200 collateral. A simulation, labelled as one.
 */
export const ENTRY = 200;
const COLLATERAL = 200;
const LEVERAGE = 5;
export const MAX_QTY = (COLLATERAL * LEVERAGE) / ENTRY;
export const LOW = 164;
export const HIGH = 180;
const FEE_BPS = 15;
const MAINT = 0.05;
export const HARD_LIQ = ENTRY - (COLLATERAL - MAX_QTY * ENTRY * MAINT) / MAX_QTY; // $170

// [open, high, low, close]. The price visits each candle's extremes, so the wicks are real
// prices the simulation used, not decoration.
const CANDLES: [number, number, number, number][] = [
  [200, 201, 197.5, 198],
  [198, 198.8, 194, 195],
  [195, 196, 190.5, 191.5],
  [191.5, 192.5, 186, 187],
  [187, 188, 181, 182.5],
  [182.5, 183.5, 176, 177.5],
  [177.5, 178, 171.5, 173],
  [173, 174, 165.5, 172],
  [172, 176, 170.5, 175],
  [175, 181, 174, 180],
  [180, 186.5, 178.5, 185.5],
  [185.5, 191, 184, 190],
  [190, 195, 188.5, 194],
  [194, 198.5, 192.5, 197.5],
  [197.5, 200.5, 196, 199],
];
const PATH: { price: number; candle: number }[] = [{ price: CANDLES[0][0], candle: 0 }];
CANDLES.forEach(([o, h, l, c], k) => {
  const down = c < o;
  for (const price of down ? [h, l, c] : [l, h, c]) PATH.push({ price, candle: k });
});

export const weight = (p: number) => (p >= HIGH ? 1 : p <= LOW ? 0 : (p - LOW) / (HIGH - LOW));

export interface Frame {
  price: number;
  candle: number;
  equity: number;
  fees: number;
  hardEquity: number;
  hardLiquidated: boolean;
}

function simulate(): Frame[] {
  const frames: Frame[] = [];
  let qty = MAX_QTY;
  let equity = COLLATERAL;
  let fees = 0;
  let last = ENTRY;
  let liquidated = false;
  for (const { price, candle } of PATH) {
    equity = Math.max(0, equity + qty * (price - last));
    const target = MAX_QTY * weight(price);
    const fee = (Math.abs(target - qty) * price * FEE_BPS) / 10_000;
    equity = Math.max(0, equity - fee);
    fees += fee;
    qty = target;
    last = price;
    const hardRaw = COLLATERAL + MAX_QTY * (price - ENTRY);
    if (!liquidated && hardRaw <= MAX_QTY * ENTRY * MAINT) liquidated = true;
    frames.push({ price, candle, equity, fees, hardEquity: liquidated ? 0 : hardRaw, hardLiquidated: liquidated });
  }
  return frames;
}

export const FRAMES = simulate();
export const LIQ_FRAME = FRAMES.findIndex((f) => f.hardLiquidated);
