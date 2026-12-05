"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { formatPrice } from "../lib/band-math";

/**
 * Exposure profile: how much of the full position size is held at each price.
 * The Wickless ramp (solid) against a standard perp's cliff at its liquidation price (dashed).
 */
export function ExposureChart({
  isLong,
  bandLow,
  bandHigh,
  entryPrice,
  markPrice,
  hardLiqPrice,
  height = 220,
}: {
  isLong: boolean;
  bandLow: number;
  bandHigh: number;
  entryPrice: number;
  markPrice: number;
  hardLiqPrice?: number;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const valid = bandLow > 0 && bandHigh > bandLow && entryPrice > 0;
  const pad = { l: 40, r: 16, t: 26, b: 26 };
  const w = width - pad.l - pad.r;
  const h = height - pad.t - pad.b;

  if (!valid) {
    return (
      <div ref={ref} style={{ height }} className="flex items-center justify-center text-[13px] text-fg-3">
        Set a band to see the exposure profile
      </div>
    );
  }

  const points = [bandLow, bandHigh, entryPrice, markPrice, hardLiqPrice ?? entryPrice].filter((v) => v > 0);
  const lo = Math.min(...points);
  const hi = Math.max(...points);
  const span = Math.max(hi - lo, entryPrice * 0.02);
  const x0 = Math.max(0, lo - span * 0.18);
  const x1 = hi + span * 0.18;
  const x = (p: number) => pad.l + ((p - x0) / (x1 - x0)) * w;
  const y = (pct: number) => pad.t + (1 - pct / 100) * h;
  const clampX = (p: number) => Math.min(x1, Math.max(x0, p));

  // Wickless ramp.
  const ramp = isLong
    ? [[x0, 0], [bandLow, 0], [bandHigh, 100], [x1, 100]]
    : [[x0, 100], [bandLow, 100], [bandHigh, 0], [x1, 0]];
  const rampPath = ramp.map(([p, v], i) => `${i ? "L" : "M"}${x(p).toFixed(1)},${y(v).toFixed(1)}`).join(" ");

  // Standard perp cliff.
  let cliffPath: string | null = null;
  if (hardLiqPrice && hardLiqPrice > x0 && hardLiqPrice < x1) {
    const L = x(hardLiqPrice).toFixed(1);
    cliffPath = isLong
      ? `M${x(x0)},${y(0)} L${L},${y(0)} L${L},${y(100)} L${x(x1)},${y(100)}`
      : `M${x(x0)},${y(100)} L${L},${y(100)} L${L},${y(0)} L${x(x1)},${y(0)}`;
  }

  const weightAt = (p: number) => {
    if (isLong) return p >= bandHigh ? 100 : p <= bandLow ? 0 : ((p - bandLow) / (bandHigh - bandLow)) * 100;
    return p <= bandLow ? 100 : p >= bandHigh ? 0 : ((bandHigh - p) / (bandHigh - bandLow)) * 100;
  };
  const markX = x(clampX(markPrice));
  const markY = y(weightAt(markPrice));
  const ticks = niceTicks(x0, x1, Math.max(3, Math.floor(w / 110)));

  return (
    <div ref={ref} className="w-full select-none">
      <svg width={width} height={height} role="img" aria-label="Exposure by price" className="block">
        {/* grid */}
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={pad.l + w} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth={1} />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill="var(--color-fg-3)">
              {v}%
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <text key={t} x={x(t)} y={height - 8} textAnchor="middle" fontSize={11} fill="var(--color-fg-3)">
            {formatPrice(t)}
          </text>
        ))}

        {/* band */}
        <rect x={x(bandLow)} y={pad.t} width={Math.max(1, x(bandHigh) - x(bandLow))} height={h} fill="var(--color-band-soft)" />
        <line x1={x(bandLow)} x2={x(bandLow)} y1={pad.t} y2={pad.t + h} stroke="var(--color-band)" strokeOpacity={0.6} />
        <line x1={x(bandHigh)} x2={x(bandHigh)} y1={pad.t} y2={pad.t + h} stroke="var(--color-band)" strokeOpacity={0.6} />
        <text x={(x(bandLow) + x(bandHigh)) / 2} y={pad.t - 8} textAnchor="middle" fontSize={11} fill="var(--color-band)">
          Band {formatPrice(bandLow)}–{formatPrice(bandHigh)}
        </text>

        {/* entry */}
        <line x1={x(entryPrice)} x2={x(entryPrice)} y1={pad.t} y2={pad.t + h} stroke="var(--color-fg-3)" strokeDasharray="2 3" />

        {/* standard perp */}
        {cliffPath && (
          <path d={cliffPath} fill="none" stroke="var(--color-down)" strokeOpacity={0.7} strokeWidth={1.25} strokeDasharray="4 3" />
        )}

        {/* wickless */}
        <path d={rampPath} fill="none" stroke="var(--color-band)" strokeWidth={2} strokeLinejoin="round" style={{ filter: "drop-shadow(0 0 5px rgba(255,178,36,0.45))" }} />

        {/* mark */}
        <line x1={markX} x2={markX} y1={pad.t} y2={pad.t + h} stroke="var(--color-fg-2)" strokeOpacity={0.5} />
        <circle cx={markX} cy={markY} r={3.5} fill="var(--color-canvas)" stroke="var(--color-band)" strokeWidth={1.5} />
      </svg>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 px-1 pt-1 text-[12px] text-fg-3">
        <span className="inline-flex items-center gap-1.5">
          <LegendSwatch kind="solid" /> Wickless exposure
        </span>
        {cliffPath && (
          <span className="inline-flex items-center gap-1.5">
            <LegendSwatch kind="dashed" /> Standard perp, liquidated at {formatPrice(hardLiqPrice!)}
          </span>
        )}
        <span>
          Entry {formatPrice(entryPrice)} · Mark {formatPrice(markPrice)} · {weightAt(markPrice).toFixed(0)}% held
        </span>
      </div>
    </div>
  );
}

function LegendSwatch({ kind }: { kind: "solid" | "dashed" }) {
  return (
    <svg width="16" height="8" aria-hidden>
      <line
        x1="0"
        x2="16"
        y1="4"
        y2="4"
        stroke={kind === "solid" ? "var(--color-band)" : "var(--color-down)"}
        strokeWidth={kind === "solid" ? 1.75 : 1.25}
        strokeDasharray={kind === "dashed" ? "4 3" : undefined}
      />
    </svg>
  );
}

export function niceTicks(min: number, max: number, count: number): number[] {
  const span = max - min;
  if (span <= 0) return [min];
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? 10 * mag;
  const out: number[] = [];
  for (let t = Math.ceil(min / step) * step; t <= max + 1e-9; t += step) out.push(Number(t.toPrecision(12)));
  return out;
}
