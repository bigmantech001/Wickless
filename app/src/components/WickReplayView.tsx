"use client";

import React, { useState } from "react";
import { Flame, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import type { WickReplayResult } from "../lib/types";

interface WickReplayViewProps {
  online: boolean;
  onRefresh: () => Promise<void>;
}

export function WickReplayView({ online, onRefresh }: WickReplayViewProps) {
  const [presetId, setPresetId] = useState<"flash_wick" | "black_swan" | "short_squeeze">(
    "flash_wick"
  );
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<WickReplayResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runReplay = async () => {
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/replay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ presetId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Replay failed");
      setResult(data);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wick replay failed");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-800/90 bg-[#0d1117] p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 font-mono text-[11px] font-semibold text-amber-300">
              <span>Live On-Chain Flash-Wick Replay Simulator</span>
            </div>
            <h2 className="mt-2.5 text-xl font-bold text-white">
              Watch Wickless Survive Real Flash Crashes on Solana
            </h2>
            <p className="mt-1 text-sm text-slate-400 max-w-2xl">
              Opens a real <code className="font-mono text-slate-200">$200 5x</code> position on{" "}
              <code className="font-mono text-emerald-300">solana-test-validator</code>, steps{" "}
              <code className="font-mono">update_oracle_price</code> +{" "}
              <code className="font-mono">rebalance_band</code> tick-by-tick through a flash wick, and compares exact equity against a Hard Perp DEX.
            </p>
          </div>

          <button
            type="button"
            disabled={running || !online}
            onClick={runReplay}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 shrink-0"
          >
            {running ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Flame className="h-4 w-4" />
            )}
            <span>
              {running ? "Executing On-Chain Ticks..." : "Run Real On-Chain Wick Replay"}
            </span>
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-3">
          {[
            {
              id: "flash_wick" as const,
              title: "SOL -17% Flash Wick & V-Bounce",
              desc: "5x Long ($200 → $166 wick → $196 recovery). Hard Perp liquidates at $168 ($0).",
            },
            {
              id: "black_swan" as const,
              title: "SOL -26% Deep Black Swan Crash",
              desc: "5x Long ($200 → $148 crash below P_low=$164). Clean USDC floor, zero bad debt.",
            },
            {
              id: "short_squeeze" as const,
              title: "Short +14% Squeeze Wick & Fade",
              desc: "5x Short ($200 → $228 squeeze → $190 target). Survives squeeze and rides profit.",
            },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPresetId(p.id)}
              className={`rounded-xl border p-4 text-left transition-all ${
                presetId === p.id
                  ? "border-emerald-500 bg-emerald-500/10"
                  : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
              }`}
            >
              <div className="text-xs font-bold text-white">{p.title}</div>
              <div className="mt-1 text-[11px] text-slate-400 leading-relaxed">
                {p.desc}
              </div>
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-300">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="rounded-xl border border-emerald-500/40 bg-[#0b1312] p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/20 pb-4">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              <div>
                <h3 className="text-base font-bold text-white">{result.title}</h3>
                <p className="text-xs font-mono text-emerald-300/80">
                  Band [${result.bandLow} – ${result.bandHigh}] vs. Hard Liq ${result.hardLiqPrice.toFixed(0)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 font-mono text-xs">
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-rose-300">
                Hard Perp: <strong>${result.finalHardPerpEquity.toFixed(2)}</strong>
              </div>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-emerald-200">
                Wickless Payout: <strong>${result.finalWicklessPayout.toFixed(2)}</strong>
              </div>
            </div>
          </div>

          {/* Dual Equity Trajectory SVG */}
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex justify-between font-mono text-xs mb-2">
              <span className="text-slate-300">Tick-by-Tick Equity Curve ($)</span>
              <div className="flex gap-4 text-[11px]">
                <span className="text-emerald-400">● Wickless Equity</span>
                <span className="text-rose-400">● Legacy Hard Perp</span>
              </div>
            </div>
            <svg viewBox="0 0 600 170" className="w-full h-44">
              {(() => {
                const maxEq = Math.max(
                  240,
                  ...result.ticks.map((t) => Math.max(t.wicklessEquity, t.hardPerpEquity))
                );
                const xStep = 520 / Math.max(1, result.ticks.length - 1);
                const toX = (i: number) => 45 + i * xStep;
                const toY = (v: number) => 140 - (v / maxEq) * 115;

                const wickPts = result.ticks
                  .map((t, i) => `${toX(i)},${toY(t.wicklessEquity)}`)
                  .join(" ");
                const hardPts = result.ticks
                  .map((t, i) => `${toX(i)},${toY(t.hardPerpEquity)}`)
                  .join(" ");

                return (
                  <>
                    <line x1={45} x2={565} y1={toY(0)} y2={toY(0)} stroke="#1e293b" />
                    <line
                      x1={45}
                      x2={565}
                      y1={toY(200)}
                      y2={toY(200)}
                      stroke="#334155"
                      strokeDasharray="3 3"
                    />
                    <polyline
                      fill="none"
                      stroke="#fb7185"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                      points={hardPts}
                    />
                    <polyline
                      fill="none"
                      stroke="#10b981"
                      strokeWidth={2.8}
                      points={wickPts}
                    />
                    {result.ticks.map((t, i) => (
                      <g key={t.step}>
                        <circle cx={toX(i)} cy={toY(t.wicklessEquity)} r={4} fill="#10b981" />
                        <circle cx={toX(i)} cy={toY(t.hardPerpEquity)} r={3} fill="#fb7185" />
                        <text
                          x={toX(i)}
                          y={158}
                          textAnchor="middle"
                          fill="#94a3b8"
                          fontSize="9"
                          fontFamily="monospace"
                        >
                          ${t.price}
                        </text>
                      </g>
                    ))}
                  </>
                );
              })()}
            </svg>
          </div>

          {/* Ticks Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-800 font-mono text-xs">
            <div className="grid grid-cols-12 bg-slate-900/90 px-3 py-2 text-[10px] uppercase text-slate-400">
              <div className="col-span-2">Tick</div>
              <div className="col-span-2 text-right">Mark</div>
              <div className="col-span-2 text-right">Weight %</div>
              <div className="col-span-2 text-right">Hard Perp</div>
              <div className="col-span-2 text-right">Wickless</div>
              <div className="col-span-2 text-right">Tx Sig</div>
            </div>
            {result.ticks.map((t) => (
              <div
                key={t.step}
                className="grid grid-cols-12 items-center border-t border-slate-800/80 px-3 py-2 tabular-nums"
              >
                <div className="col-span-2 text-slate-300">{t.label}</div>
                <div className="col-span-2 text-right text-white">${t.price}</div>
                <div className="col-span-2 text-right text-sky-300">
                  {t.wicklessWeightPct.toFixed(0)}%
                </div>
                <div
                  className={`col-span-2 text-right font-semibold ${
                    t.hardPerpLiquidated ? "text-rose-400" : "text-slate-300"
                  }`}
                >
                  {t.hardPerpLiquidated ? "LIQ ($0)" : `$${t.hardPerpEquity.toFixed(2)}`}
                </div>
                <div className="col-span-2 text-right font-bold text-emerald-300">
                  ${t.wicklessEquity.toFixed(2)}
                </div>
                <div className="col-span-2 text-right text-[10px] text-slate-500 truncate pl-2">
                  {t.txSig || "-"}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
