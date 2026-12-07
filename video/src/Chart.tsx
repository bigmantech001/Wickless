import React from "react";
import { C, mono } from "./theme";

/**
 * The film's stage: one price chart, the flash-wick path the on-chain replay uses
 * (200 → 166 → 196), drawn as candles. Everything else is laid over it.
 */
export const BOX = { x0: 150, x1: 1560, yt: 250, yb: 930 };
const P = { min: 156, max: 207 };
export const yOf = (p: number) => BOX.yb - ((p - P.min) / (P.max - P.min)) * (BOX.yb - BOX.yt);
export const N = 56;
export const ENTRY = 200, LIQ = 170, BAND_LOW = 164, BAND_HIGH = 180;

const KEYS: [number, number][] = [[0, 200], [12, 200], [16, 180], [19, 175], [21.5, 170], [24, 166], [27, 172], [31, 180], [44, 196], [55, 196.4]];
const noise = (i: number, k = 1) => Math.sin(i * 12.9898 * k) * 43758.5453 % 1;
function base(i: number) {
  for (let k = 1; k < KEYS.length; k++) {
    if (i <= KEYS[k][0]) {
      const [a, pa] = KEYS[k - 1], [b, pb] = KEYS[k];
      return pa + ((pb - pa) * (i - a)) / (b - a);
    }
  }
  return KEYS[KEYS.length - 1][1];
}
export const CLOSES = Array.from({ length: N }, (_, i) => base(i) + noise(i) * (i < 12 || i > 44 ? 0.7 : 0.9));
/** Price at a fractional candle index. */
export const priceAt = (t: number) => {
  const i = Math.max(0, Math.min(N - 1, t));
  const a = Math.floor(i), b = Math.min(N - 1, a + 1);
  return CLOSES[a] + (CLOSES[b] - CLOSES[a]) * (i - a);
};
/** Band weight for a long: full size above the band, zero below it. */
export const weightAt = (p: number) => Math.max(0, Math.min(1, (p - BAND_LOW) / (BAND_HIGH - BAND_LOW)));

const STEP = (BOX.x1 - BOX.x0 - 40) / N;
export const xOf = (i: number) => BOX.x0 + 20 + STEP * (i + 0.5);

export const Chart: React.FC<{
  /** Candles drawn so far (fractional: the last one is still forming). */
  upto: number;
  liqLine?: number; // 0..1 opacity of the single liquidation line
  band?: number; // 0..1 opacity of the band
  liquidatedAt?: number; // candle index where the standard perp died, to mark it
  dim?: number;
  children?: React.ReactNode;
}> = ({ upto, liqLine = 0, band = 0, liquidatedAt, dim = 1, children }) => {
  const ticks = [200, 190, 180, 170, 160];
  const last = priceAt(Math.max(0, upto - 1));
  const candles = [];
  for (let i = 0; i < Math.min(N, Math.ceil(upto)); i++) {
    const part = Math.min(1, upto - i);
    const open = i === 0 ? CLOSES[0] : CLOSES[i - 1];
    const close = open + (CLOSES[i] - open) * part;
    const hi = Math.max(open, close) + Math.abs(noise(i, 3)) * 1.1 * part;
    const lo = Math.min(open, close) - Math.abs(noise(i, 7)) * 1.1 * part;
    const up = close >= open;
    const col = up ? C.up : C.down;
    const x = xOf(i);
    candles.push(
      <g key={i}>
        <line x1={x} x2={x} y1={yOf(hi)} y2={yOf(lo)} stroke={col} strokeWidth={2} />
        <rect x={x - STEP * 0.31} width={STEP * 0.62} y={yOf(Math.max(open, close))} height={Math.max(2, Math.abs(yOf(open) - yOf(close)))} fill={col} />
      </g>
    );
  }
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, opacity: dim }}>
      {ticks.map((p) => (
        <g key={p}>
          <line x1={BOX.x0} x2={BOX.x1} y1={yOf(p)} y2={yOf(p)} stroke={C.line} strokeWidth={1} />
          <text x={BOX.x1 + 22} y={yOf(p) + 6} fill={C.fg3} fontFamily={mono} fontSize={18}>{p.toFixed(2)}</text>
        </g>
      ))}
      <line x1={BOX.x1} x2={BOX.x1} y1={BOX.yt} y2={BOX.yb} stroke={C.lineStrong} />
      {band > 0 && (
        <g opacity={band}>
          <rect x={BOX.x0} width={BOX.x1 - BOX.x0} y={yOf(BAND_HIGH)} height={yOf(BAND_LOW) - yOf(BAND_HIGH)} fill={C.band} opacity={0.13} />
          <line x1={BOX.x0} x2={BOX.x1} y1={yOf(BAND_HIGH)} y2={yOf(BAND_HIGH)} stroke={C.band} strokeWidth={2} strokeDasharray="10 8" />
          <line x1={BOX.x0} x2={BOX.x1} y1={yOf(BAND_LOW)} y2={yOf(BAND_LOW)} stroke={C.band} strokeWidth={2} strokeDasharray="10 8" />
          <Label y={yOf(BAND_HIGH)} text={`BAND ${BAND_HIGH.toFixed(2)}`} bg={C.band} fg="#140d00" />
          <Label y={yOf(BAND_LOW)} text={`BAND ${BAND_LOW.toFixed(2)}`} bg={C.band} fg="#140d00" />
        </g>
      )}
      {liqLine > 0 && (
        <g opacity={liqLine}>
          <line x1={BOX.x0} x2={BOX.x1} y1={yOf(LIQ)} y2={yOf(LIQ)} stroke={C.down} strokeWidth={2} strokeDasharray="4 8" />
          <Label y={yOf(LIQ)} text={`LIQ ${LIQ.toFixed(2)}`} bg={C.down} fg="#1a0002" />
        </g>
      )}
      <line x1={BOX.x0} x2={BOX.x1} y1={yOf(ENTRY)} y2={yOf(ENTRY)} stroke={C.fg3} strokeWidth={1} strokeDasharray="2 8" />
      {candles}
      {liquidatedAt != null && upto >= liquidatedAt && (
        <g>
          <circle cx={xOf(liquidatedAt)} cy={yOf(LIQ)} r={11} fill="none" stroke={C.down} strokeWidth={3} />
          <line x1={xOf(liquidatedAt) - 7} x2={xOf(liquidatedAt) + 7} y1={yOf(LIQ) - 7} y2={yOf(LIQ) + 7} stroke={C.down} strokeWidth={3} />
          <line x1={xOf(liquidatedAt) - 7} x2={xOf(liquidatedAt) + 7} y1={yOf(LIQ) + 7} y2={yOf(LIQ) - 7} stroke={C.down} strokeWidth={3} />
        </g>
      )}
      {upto > 0.5 && <Label y={yOf(last)} text={last.toFixed(2)} bg={C.fg} fg={C.canvas} bold />}
      {children}
    </svg>
  );
};

const Label: React.FC<{ y: number; text: string; bg: string; fg: string; bold?: boolean }> = ({ y, text, bg, fg, bold }) => (
  <g>
    <rect x={BOX.x1 + 8} y={y - 16} width={text.length * 12.4 + 22} height={32} fill={bg} />
    <text x={BOX.x1 + 19} y={y + 7} fill={fg} fontFamily={mono} fontSize={19} fontWeight={bold ? 700 : 500}>{text}</text>
  </g>
);
