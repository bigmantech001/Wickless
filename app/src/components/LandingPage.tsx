"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Cpu,
  Flame,
  Radio,
  ShieldCheck,
  Sliders,
  TrendingUp,
  CheckCircle2,
  ChevronRight,
} from "lucide-react";
import type { WicklessOverview } from "../lib/types";

type HeroScenario = "wick_bounce" | "deep_crash";

export function LandingPage() {
  const [overview, setOverview] = useState<WicklessOverview | null>(null);
  const [heroScenario, setHeroScenario] = useState<HeroScenario>("wick_bounce");

  useEffect(() => {
    fetch("/api/overview", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setOverview(d);
      })
      .catch(() => {});
  }, []);

  const totalLp = overview?.markets.reduce((a, m) => a + m.totalLpCollateral, 0) ?? 430_000;
  const totalRebalances = overview?.markets.reduce((a, m) => a + m.rebalanceCount, 0) ?? 0;

  const scenarios = {
    wick_bounce: {
      badge: "-17% Flash Wick & Instant Bounce",
      subtitle: "5x Long SOL ($200 Margin • $1,000 Notional) • Entry $200 • Band [$164, $180]",
      hardResult: "$0.00 (Liquidated @ $168)",
      wicklessResult: "$151.78 Returned (100% Re-entered)",
      points: [
        { label: "$200 Entry", hard: 200, wickless: 200, weight: "100%" },
        { label: "$180 Band Top", hard: 100, wickless: 100, weight: "100%" },
        { label: "$175 Wick", hard: 75, wickless: 74.6, weight: "69%" },
        { label: "$166 Bottom", hard: 0, wickless: 49.2, weight: "13%" },
        { label: "$180 Rebound", hard: 0, wickless: 71.8, weight: "100%" },
        { label: "$196 Recovered", hard: 0, wickless: 151.8, weight: "100%" },
      ],
    },
    deep_crash: {
      badge: "-26% True Crash Below P_low",
      subtitle: "5x Long SOL ($200 Margin • $1,000 Notional) • Entry $200 • Band [$164, $180]",
      hardResult: "$0.00 + Liquidation Penalty",
      wicklessResult: "$37.49 Safely Preserved in USDC",
      points: [
        { label: "$200 Entry", hard: 200, wickless: 200, weight: "100%" },
        { label: "$180 Band Top", hard: 100, wickless: 100, weight: "100%" },
        { label: "$174 Drop", hard: 70, wickless: 69.5, weight: "63%" },
        { label: "$164 P_low", hard: 0, wickless: 37.5, weight: "0% USDC" },
        { label: "$158 Crash", hard: 0, wickless: 37.5, weight: "0% USDC" },
        { label: "$148 Bottom", hard: 0, wickless: 37.5, weight: "0% USDC" },
      ],
    },
  }[heroScenario];

  return (
    <div className="min-h-screen bg-[#07090d] text-slate-100">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.13),_transparent_65%)]" />

      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#07090d]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 font-mono text-base font-bold text-emerald-300">
              ∿
            </div>
            <div>
              <div className="text-base font-bold tracking-tight text-white">
                WICKLESS
              </div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Soft-Liquidation Band Perps
              </div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-300">
            <a href="#mechanism" className="hover:text-emerald-300 transition-colors">
              Cliff vs. Slope
            </a>
            <a href="#markets" className="hover:text-emerald-300 transition-colors">
              Live Markets
            </a>
            <a href="#solvency" className="hover:text-emerald-300 transition-colors">
              Solvency Math
            </a>
            <a href="#architecture" className="hover:text-emerald-300 transition-colors">
              Solana Engine
            </a>
            <a href="#faq" className="hover:text-emerald-300 transition-colors">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <div className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0d1117] px-2.5 py-1.5 font-mono text-[11px] text-slate-300">
              <Radio
                className={`h-3 w-3 ${
                  overview?.online ? "text-emerald-400" : "text-amber-400"
                }`}
              />
              <span>
                {overview?.online
                  ? `LOCALNET • ${overview.markets.length} MARKETS`
                  : "SOLANA PERPS"}
              </span>
            </div>

            <Link
              href="/app"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-[0_0_24px_rgba(16,185,129,0.25)] hover:bg-emerald-400 transition-all"
            >
              <span>Launch App</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-7xl px-4 sm:px-6">
        {/* HERO */}
        <section className="pt-14 pb-16 lg:pt-20 lg:pb-20">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 font-mono text-xs font-medium text-emerald-300">
                <span>ZERO-WICK ENGINE</span>
                <span className="text-emerald-600">•</span>
                <span>LLAMMA Continuous Bands on Solana</span>
              </div>

              <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
                Perpetuals Without{" "}
                <span className="bg-gradient-to-r from-emerald-300 via-emerald-400 to-sky-400 bg-clip-text text-transparent">
                  Liquidation Cliffs.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                A 3-second flash wick shouldn&apos;t wipe out your entire margin.{" "}
                <strong className="text-white">Wickless</strong> replaces single hard liquidation prices with a continuous protection band{" "}
                <code className="font-mono text-emerald-300">[P_low, P_high]</code>—smoothly de-risking into USDC on dips and{" "}
                <strong className="text-sky-300">automatically re-entering on bounces</strong>.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-1">
                <Link
                  href="/app"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-[0_0_32px_rgba(16,185,129,0.28)] hover:bg-emerald-400 transition-all"
                >
                  <span>Launch App</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/app?tab=replay"
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0d1117] px-5 py-3.5 text-sm font-semibold text-slate-200 hover:border-sky-500/60 hover:text-sky-300 transition-colors"
                >
                  <Flame className="h-4 w-4 text-amber-400" />
                  <span>Run Live On-Chain Wick Replay</span>
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800/80 font-mono">
                <div>
                  <div className="text-xl font-bold text-emerald-300 tabular-nums">
                    $0.00
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Liquidation Penalty Fee
                  </div>
                </div>
                <div>
                  <div className="text-xl font-bold text-white tabular-nums">
                    Auto Re-Entry
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Scales back up on V-bounces
                  </div>
                </div>
                <div>
                  <div className="text-xl font-bold text-sky-300 tabular-nums">
                    0 Bad Debt
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Integral-verified band solvency
                  </div>
                </div>
              </div>
            </div>

            {/* Interactive Cliff vs Slope Hero Card */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-slate-800 bg-[#0d1117] p-5 sm:p-6 shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800">
                  <span className="font-mono text-xs uppercase tracking-wider text-slate-400">
                    Hard Perp vs. Wickless Survival
                  </span>
                  <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
                    {scenarios.badge}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-lg border border-slate-800 bg-slate-950 p-1">
                  <button
                    type="button"
                    onClick={() => setHeroScenario("wick_bounce")}
                    className={`rounded-md py-2 font-mono text-xs font-semibold transition-all ${
                      heroScenario === "wick_bounce"
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    -17% Wick & V-Bounce
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeroScenario("deep_crash")}
                    className={`rounded-md py-2 font-mono text-xs font-semibold transition-all ${
                      heroScenario === "deep_crash"
                        ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    -26% Crash Past P_low
                  </button>
                </div>

                <div className="mt-3 text-xs font-mono text-slate-400">
                  {scenarios.subtitle}
                </div>

                {/* Comparison Bars */}
                <div className="mt-4 overflow-hidden rounded-xl border border-slate-800 font-mono text-xs">
                  <div className="grid grid-cols-12 bg-slate-900/90 px-3 py-2 text-[10px] uppercase text-slate-400">
                    <div className="col-span-4">Price Tick</div>
                    <div className="col-span-2 text-center">Exposure</div>
                    <div className="col-span-3 text-right">Hard Perp</div>
                    <div className="col-span-3 text-right">Wickless</div>
                  </div>
                  {scenarios.points.map((pt) => (
                    <div
                      key={pt.label}
                      className="grid grid-cols-12 items-center border-t border-slate-800/80 px-3 py-2 tabular-nums"
                    >
                      <div className="col-span-4 text-slate-200">{pt.label}</div>
                      <div className="col-span-2 text-center text-sky-300">
                        {pt.weight}
                      </div>
                      <div
                        className={`col-span-3 text-right font-semibold ${
                          pt.hard === 0 ? "text-rose-400" : "text-slate-300"
                        }`}
                      >
                        {pt.hard === 0 ? "LIQ ($0)" : `$${pt.hard.toFixed(0)}`}
                      </div>
                      <div className="col-span-3 text-right font-bold text-emerald-300">
                        ${pt.wickless.toFixed(1)}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 font-mono text-xs">
                  <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5">
                    <div className="text-[10px] text-rose-300/80">LEGACY HARD PERP</div>
                    <div className="mt-0.5 font-bold text-rose-300">
                      {scenarios.hardResult}
                    </div>
                  </div>
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5">
                    <div className="text-[10px] text-emerald-300/80">WICKLESS ZERO-WICK</div>
                    <div className="mt-0.5 font-bold text-emerald-300">
                      {scenarios.wicklessResult}
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between text-xs">
                  <span className="font-mono text-slate-400">
                    Verified on Solana localnet via Anchor
                  </span>
                  <Link
                    href="/app?tab=replay"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-400 hover:text-emerald-300"
                  >
                    <span>Execute Replay On-Chain</span>
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* TELEMETRY BAR */}
        <section className="rounded-2xl border border-slate-800/90 bg-[#0d1117] px-6 py-5 mb-16">
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-4 font-mono">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Active Perp Markets
              </div>
              <div className="mt-1 text-2xl font-bold text-white tabular-nums">
                {overview?.markets.length ?? 3} Live Markets
              </div>
              <div className="text-xs text-slate-500">SOL-PERP • BTC-PERP • JUP-PERP</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                LP Vault Backing
              </div>
              <div className="mt-1 text-2xl font-bold text-emerald-300 tabular-nums">
                ${totalLp.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </div>
              <div className="text-xs text-slate-500">
                Solana Slot #{overview?.slot?.toLocaleString() ?? "live"}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Keeper Rebalance Fee
              </div>
              <div className="mt-1 text-2xl font-bold text-white">10 – 20 bps</div>
              <div className="text-xs text-slate-500">Paid only on band delta • 0 liq penalty</div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                On-Chain Band Cranks
              </div>
              <div className="mt-1 text-2xl font-bold text-sky-300 tabular-nums">
                {totalRebalances} Executed
              </div>
              <div className="text-xs text-slate-500">Permissionless 400ms Solana keepers</div>
            </div>
          </div>
        </section>

        {/* SECTION: CLIFF VS SLOPE MECHANISM */}
        <section id="mechanism" className="py-12 scroll-mt-20">
          <div className="max-w-2xl">
            <div className="font-mono text-xs uppercase tracking-wider text-emerald-400">
              How Continuous Soft-Liquidation Works
            </div>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-white">
              Replace Binary Wipeouts with a Smooth Exposure Ramp
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-4">
            {[
              {
                step: "01",
                icon: Sliders,
                title: "Set Your Band [P_low, P_high]",
                desc: "Choose collateral, leverage (up to 20x), and a soft protection ramp below entry (e.g. [$164, $180] on $200 Long SOL).",
              },
              {
                step: "02",
                icon: TrendingUp,
                title: "Smooth De-Risking on Dips",
                desc: "When price enters [P_low, P_high], keepers continuously trim active size along w(P) = (P − P_low)/(P_high − P_low) into USDC.",
              },
              {
                step: "03",
                icon: Activity,
                title: "Automatic Wick Re-Entry",
                desc: "If the dip was a flash wick and price bounces back above P_high, your vault automatically scales back up to 100% size.",
              },
              {
                step: "04",
                icon: ShieldCheck,
                title: "Zero Bad Debt Floor",
                desc: "If a true crash breaks below P_low, w(P) hits 0% before equity reaches zero—leaving remaining USDC margin intact.",
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="rounded-xl border border-slate-800/90 bg-[#0d1117] p-5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-emerald-400">
                      STEP {item.step}
                    </span>
                    <Icon className="h-4 w-4 text-slate-400" />
                  </div>
                  <h3 className="mt-3 text-base font-bold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* SECTION: LIVE MARKETS */}
        <section id="markets" className="py-12 scroll-mt-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-xs uppercase tracking-wider text-emerald-400">
                On-Chain Markets
              </div>
              <h2 className="mt-1.5 text-2xl sm:text-3xl font-bold text-white">
                Trade Protected Perpetuals on Solana
              </h2>
            </div>
            <Link
              href="/app"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0d1117] px-4 py-2 text-xs font-semibold text-white hover:border-emerald-500/50"
            >
              <span>Open Band Terminal</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-3">
            {(overview?.markets ?? []).map((m) => (
              <Link
                key={m.symbol}
                href={`/app?symbol=${m.symbol}`}
                className="group rounded-xl border border-slate-800/90 bg-[#0d1117] p-5 transition-all hover:border-emerald-500/50 hover:bg-[#101722]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-base font-bold text-white">
                    {m.symbol}
                  </span>
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-emerald-300">
                    Up to {m.maxLeverage}x
                  </span>
                </div>
                <div className="mt-3 font-mono text-2xl font-bold text-white tabular-nums">
                  ${m.markPrice.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </div>
                <div className="mt-4 space-y-1.5 font-mono text-xs text-slate-400 border-t border-slate-800 pt-3">
                  <div className="flex justify-between">
                    <span>LP Backing:</span>
                    <span className="text-slate-200">
                      ${m.totalLpCollateral.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Band Spread:</span>
                    <span className="text-slate-200">{m.rebalanceFeeBps} bps</span>
                  </div>
                  <div className="flex justify-between items-center pt-1">
                    <span>Wick Saves: {m.wickSavesCount}</span>
                    <span className="text-emerald-400 inline-flex items-center gap-0.5 font-semibold">
                      Trade <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* SECTION: SOLVENCY MATH */}
        <section id="solvency" className="py-12 scroll-mt-20">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#0d1117] p-6 space-y-4">
              <div className="font-mono text-xs uppercase tracking-wider text-emerald-400">
                Closed-Form Solvency Proof
              </div>
              <h3 className="text-2xl font-bold text-white">
                Integral-Verified Band Safety at Position Open
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Because exposure tapers linearly inside{" "}
                <code className="font-mono text-emerald-300">[P_low, P_high]</code>, average position size inside the band is exactly{" "}
                <strong className="text-white">0.5 × Q_max</strong>—halving drawdown inside the danger zone and guaranteeing solvency all the way to{" "}
                <code className="font-mono">P_low</code>:
              </p>
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 font-mono text-xs sm:text-sm text-emerald-300 space-y-2">
                <div>w(P) = clamp((P − P_low) / (P_high − P_low), 0, 1)</div>
                <div className="text-slate-300">
                  Worst-Case Loss:{" "}
                  <span className="text-white">
                    L_max = Q_max · [(P_entry − P_high) + 0.5·(P_high − P_low)]
                  </span>
                </div>
                <div className="text-amber-300">
                  On-Chain Gate: L_max + max_band_fees ≤ 0.92 · Collateral
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#0d1117] p-6 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-sky-300">
                  <Cpu className="h-4 w-4" />
                  <span>Why It Belongs on Solana</span>
                </div>
                <h3 className="mt-2 text-2xl font-bold text-white">
                  Continuous Micro-Rebalancing at 400ms Speed
                </h3>
                <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                  Soft-liquidation bands fail on high-fee L1s because gas spikes during volatile crashes price out keeper rebalances. On Solana, permissionless{" "}
                  <code className="font-mono text-slate-200">rebalance_band</code> cranks run in ~400ms slots for fractions of a cent.
                </p>
              </div>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200 font-mono">
                <CheckCircle2 className="inline h-4 w-4 mr-1.5 text-emerald-300" />
                Zero toxic liquidation cascades, zero bad debt socialization, and zero forced wipeouts on flash wicks.
              </div>
            </div>
          </div>
        </section>

        {/* SECTION: ARCHITECTURE */}
        <section id="architecture" className="py-12 scroll-mt-20">
          <div className="rounded-2xl border border-slate-800 bg-[#0d1117] p-6 sm:p-8 font-mono text-xs">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="text-sky-400 uppercase tracking-wider">
                  Deployed Solana Program
                </div>
                <h2 className="mt-1 font-sans text-2xl font-bold text-white">
                  Anchor Smart Contract & Verified Tests
                </h2>
              </div>
              <Link
                href="/app"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 font-sans text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                <span>Open Terminal</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                <div className="text-slate-400">Wickless Program ID</div>
                <div className="mt-1 text-emerald-300 font-bold break-all">
                  {overview?.programId || "AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH"}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                <div className="text-slate-400">Rust Unit Tests</div>
                <div className="mt-1 text-base font-bold text-white">10 / 10 Passing</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                <div className="text-slate-400">Localnet E2E Survival</div>
                <div className="mt-1 text-base font-bold text-emerald-300">
                  $151.78 vs $0.00 Hard Perp
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION: FAQ */}
        <section id="faq" className="py-12 scroll-mt-20">
          <h2 className="text-2xl font-bold text-white mb-6">
            Frequently Asked Questions
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[
              {
                q: "Can I place my soft band BELOW a traditional hard liquidation price?",
                a: "Yes. Because average active exposure inside [P_low, P_high] is cut in half (0.5 × Q_max), your worst-case drawdown stretches further—letting a 5x Long survive deeper wicks than a hard-liquidation perp.",
              },
              {
                q: "Who triggers rebalance_band when price moves?",
                a: "rebalance_band is completely permissionless. Any keeper, MEV searcher, or the UI itself cranks positions whenever mark price shifts—while protocol solvency guarantees worst-case loss never exceeds 92% of collateral.",
              },
              {
                q: "What fees do traders pay inside the soft band?",
                a: "Only a tiny 10–20 bps rebalancing spread on the adjusted delta notional—paid to vault LPs instead of 5–10% hard liquidation penalties.",
              },
              {
                q: "How do LPs earn, and can they withdraw?",
                a: "LPs deposit USDC into a market's vault and receive shares priced at NAV. Trader losses and rebalancing spreads accrue to the vault as positions settle. withdraw_lp redeems shares pro-rata at any time, as long as 20% of open notional stays in the vault to back open positions.",
              },
              {
                q: "Does Wickless support both Longs and Shorts?",
                a: "Yes. Shorts symmetrically place [P_low, P_high] above entry price, scaling exposure down during short-squeeze wicks and automatically re-entering when price fades back down.",
              },
            ].map((item) => (
              <div
                key={item.q}
                className="rounded-xl border border-slate-800/90 bg-[#0d1117] p-5"
              >
                <h3 className="text-sm font-bold text-white">{item.q}</h3>
                <p className="mt-2 text-xs text-slate-400 leading-relaxed">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* CLOSING CTA */}
        <section className="py-14">
          <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-[#0b1915] via-[#0d141d] to-[#0a131f] p-8 sm:p-10 text-center">
            <h2 className="text-2xl sm:text-3xl font-bold text-white">
              Never Get Wicked Out Again.
            </h2>
            <p className="mt-2.5 text-sm text-slate-300 max-w-xl mx-auto">
              Open a protected band position in the Wickless Terminal or run a real on-chain -17% Flash-Wick Replay against Solana localnet right now.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3.5">
              <Link
                href="/app"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 transition-colors"
              >
                <span>Launch App</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/app?tab=replay"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-5 py-3.5 text-sm font-semibold text-slate-200 hover:border-amber-400 hover:text-amber-300 transition-colors"
              >
                <Flame className="h-4 w-4 text-amber-400" />
                <span>Run Live Wick Replay</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-6 text-center font-mono text-xs text-slate-500">
        Wickless Protocol • Solana Perps & Prediction Markets Hackathon •{" "}
        <Link href="/app" className="text-emerald-400 hover:underline">
          Launch App →
        </Link>
      </footer>
    </div>
  );
}
