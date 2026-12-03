"use client";

import React from "react";

interface BandRampChartProps {
  markPrice: number;
  bandLow: number;
  bandHigh: number;
  hardLiqPrice: number;
  isLong: boolean;
}

export function BandRampChart({
  markPrice,
  bandLow,
  bandHigh,
  hardLiqPrice,
  isLong,
}: BandRampChartProps) {
  const minX = isLong
    ? Math.min(bandLow * 0.9, hardLiqPrice * 0.92)
    : markPrice * 0.92;
  const maxX = isLong
    ? Math.max(markPrice * 1.08, bandHigh * 1.15)
    : Math.max(bandHigh * 1.1, hardLiqPrice * 1.08);
  const span = Math.max(1e-6, maxX - minX);

  const toX = (price: number) =>
    36 + Math.max(0, Math.min(1, (price - minX) / span)) * 388;
  const toY = (weightPct: number) => 136 - (weightPct / 100) * 108;

  const xLow = toX(bandLow);
  const xHigh = toX(bandHigh);
  const xMark = toX(markPrice);
  const xHard = toX(hardLiqPrice);

  const polyPoints = isLong
    ? `${toX(minX)},${toY(0)} ${xLow},${toY(0)} ${xHigh},${toY(100)} ${toX(maxX)},${toY(100)}`
    : `${toX(minX)},${toY(100)} ${xLow},${toY(100)} ${xHigh},${toY(0)} ${toX(maxX)},${toY(0)}`;

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#0d1117] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 font-mono text-xs">
        <span className="text-slate-300 uppercase tracking-wider">
          Soft-Liquidation Exposure Ramp w(P)
        </span>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="text-emerald-400">― Wickless Slope</span>
          <span className="text-rose-400">- - Hard Perp Cliff (${hardLiqPrice.toFixed(2)})</span>
        </div>
      </div>

      <svg viewBox="0 0 440 165" className="w-full h-44 overflow-visible">
        {/* Horizontal grid */}
        {[0, 50, 100].map((pct) => (
          <g key={pct}>
            <line
              x1={36}
              x2={424}
              y1={toY(pct)}
              y2={toY(pct)}
              stroke="#1e293b"
              strokeDasharray="3 3"
            />
            <text
              x={30}
              y={toY(pct) + 4}
              textAnchor="end"
              fill="#64748b"
              fontSize="10"
              fontFamily="monospace"
            >
              {pct}%
            </text>
          </g>
        ))}

        {/* Soft-Band Shaded Zone */}
        <rect
          x={xLow}
          y={24}
          width={Math.max(2, xHigh - xLow)}
          height={112}
          fill="rgba(16, 185, 129, 0.08)"
          stroke="rgba(16, 185, 129, 0.25)"
          strokeWidth={1}
        />

        {/* Hard Perp Cliff Line */}
        <line
          x1={xHard}
          x2={xHard}
          y1={20}
          y2={140}
          stroke="#fb7185"
          strokeWidth={1.5}
          strokeDasharray="4 4"
        />

        {/* Exposure Slope Polyline */}
        <polyline
          fill="none"
          stroke="#10b981"
          strokeWidth={2.5}
          points={polyPoints}
        />

        {/* Current Mark Price Marker */}
        <line
          x1={xMark}
          x2={xMark}
          y1={18}
          y2={140}
          stroke="#38bdf8"
          strokeWidth={1.5}
        />
        <circle cx={xMark} cy={22} r={4} fill="#38bdf8" />
        <text
          x={xMark}
          y={12}
          textAnchor="middle"
          fill="#7dd3fc"
          fontSize="10"
          fontFamily="monospace"
        >
          Mark ${markPrice.toFixed(markPrice < 10 ? 2 : 0)}
        </text>

        {/* Bottom Axis Labels */}
        <text
          x={xLow}
          y={156}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize="10"
          fontFamily="monospace"
        >
          P_low ${bandLow.toFixed(bandLow < 10 ? 2 : 0)}
        </text>
        <text
          x={xHigh}
          y={156}
          textAnchor="middle"
          fill="#6ee7b7"
          fontSize="10"
          fontFamily="monospace"
        >
          P_high ${bandHigh.toFixed(bandHigh < 10 ? 2 : 0)}
        </text>
      </svg>
    </div>
  );
}
