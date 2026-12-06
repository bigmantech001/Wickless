"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ATLAS_DEFAULTS, backtest, summarize, type AtlasData, type AtlasParams, type AtlasResult } from "../../lib/atlas";
import { TradingChart, type Candle, type LineSpec, type MarkerSpec, type PriceLineSpec } from "../charts/TradingChart";
import { Slider } from "../landing/BandDesigner";
import { ButtonLink, Spinner, Tag, cx } from "../ui";

const PRESETS: { id: string; label: string; detail: string; p: Partial<AtlasParams> }[] = [
  { id: "tight", label: "Tight band", detail: "5x · 2–4%", p: { leverage: 5, nearPct: 2, farPct: 4 } },
  { id: "classic", label: "Deep band", detail: "5x · 10–18%", p: { leverage: 5, nearPct: 10, farPct: 18 } },
  { id: "wide", label: "Low leverage", detail: "3x · 15–30%", p: { leverage: 3, nearPct: 15, farPct: 30 } },
];

/** Notes on days with outside context worth showing next to the numbers. */
const CONTEXT: Record<string, string> = {
  "2025-10-10": "Largest liquidation day on record: about $19B of leveraged positions closed across crypto in 24 hours (Coinglass).",
};

const usd0 = (v: number) => `$${Math.round(v).toLocaleString("en-US")}`;
const px = (v: number) => (v >= 100 ? v.toFixed(2) : v.toFixed(v >= 10 ? 2 : 3));
const longDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function AtlasView() {
  const [data, setData] = useState<AtlasData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [params, setParams] = useState<AtlasParams>({ ...ATLAS_DEFAULTS, ...PRESETS[0].p });
  const [selected, setSelected] = useState<string>("2025-10-10");

  useEffect(() => {
    let cancelled = false;
    fetch("/atlas/sol.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: AtlasData) => !cancelled && setData(d))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  const results = useMemo(() => (data ? data.events.map((e) => ({ ev: e, r: backtest(e, params) })) : []), [data, params]);
  const summary = useMemo(() => summarize(results.map((x) => x.r), params.collateral), [results, params.collateral]);
  const current = results.find((x) => x.ev.id === selected) ?? results[0];
  const valid = results[0]?.r.preview.valid ?? true;
  const preset = PRESETS.find((p) => p.p.leverage === params.leverage && p.p.nearPct === params.nearPct && p.p.farPct === params.farPct)?.id;
  const set = (patch: Partial<AtlasParams>) => setParams((p) => ({ ...p, ...patch }));

  return (
    <div className="wrap pb-20 pt-12 sm:pt-16">
      {/* Head */}
      <div className="flex items-center gap-3 font-mono text-[12px] uppercase tracking-[0.16em]">
        <span className="text-band">[atlas]</span>
        <span className="text-fg-3">/ real price history</span>
        <span className="inline-block h-3 w-[7px] animate-blink bg-band" aria-hidden />
        <span className="h-px flex-1 bg-gradient-to-r from-line-strong to-transparent" aria-hidden />
      </div>
      <h1 className="mt-5 text-[clamp(40px,6.5vw,88px)] font-extrabold leading-[0.95] tracking-[-0.045em] text-fg">
        Wick Atlas<span className="text-band">.</span>
      </h1>
      <p className="mt-5 max-w-[70ch] text-[16px] leading-relaxed text-fg-2 sm:text-[17px]">
        SOL&apos;s biggest one-day crashes and squeezes since 2023, replayed minute by minute. Each window opens a standard perp and a
        Wickless band position six hours before the extreme and closes both six hours after: same entry, same leverage, same{" "}
        {usd0(params.collateral)} collateral. Longs on crash days, shorts on squeeze days.
      </p>

      {/* Controls + summary */}
      <div className="mt-10 grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div data-label="position" className="frame space-y-5 p-5">
          <div className="grid grid-cols-3 gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => set(p.p)}
                className={cx(
                  "border px-2 py-2 text-left transition-colors",
                  preset === p.id ? "border-band bg-band-soft" : "border-line-strong hover:border-fg-3"
                )}
              >
                <div className={cx("text-[12px] font-semibold", preset === p.id ? "text-band" : "text-fg")}>{p.label}</div>
                <div className="mt-0.5 font-mono text-[10.5px] text-fg-3">{p.detail}</div>
              </button>
            ))}
          </div>
          <Slider label="Leverage" value={params.leverage} display={`${params.leverage.toFixed(1)}x`} min={1} max={10} step={0.5} onChange={(v) => set({ leverage: v })} />
          <Slider
            label="Band starts"
            value={params.nearPct}
            display={`${params.nearPct.toFixed(1)}% from entry`}
            min={0.5}
            max={30}
            step={0.5}
            onChange={(v) => set({ nearPct: v, farPct: Math.max(params.farPct, v + 0.5) })}
          />
          <Slider
            label="Band ends"
            value={params.farPct}
            display={`${params.farPct.toFixed(1)}% from entry`}
            min={1}
            max={50}
            step={0.5}
            onChange={(v) => set({ farPct: v, nearPct: Math.min(params.nearPct, v - 0.5) })}
          />
          <div>
            <div className="text-[12.5px] font-medium text-fg-2">Keeper rebalances every</div>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              {[0.25, 0.5, 1, 2].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => set({ keeperStepPct: s })}
                  className={cx(
                    "h-8 border font-mono text-[12px] transition-colors",
                    params.keeperStepPct === s ? "border-band bg-band-soft text-band" : "border-line-strong text-fg-2 hover:border-fg-3"
                  )}
                >
                  {s}%
                </button>
              ))}
            </div>
          </div>
          {!valid && (
            <div className="border-l-2 border-down bg-down/10 px-3 py-2 text-[12.5px] text-fg">
              The program would refuse this band. {results[0]?.r.preview.reason}.
            </div>
          )}
        </div>

        <div className="grid min-w-0 content-start gap-5">
          <div className="grid gap-px border border-line-strong bg-line sm:grid-cols-2 xl:grid-cols-4">
            <Summary k="Standard perp liquidated" v={data ? `${summary.stdLiquidated} / ${summary.events}` : "—"} tone="down" />
            <Summary k="Wickless finished ahead" v={data ? `${summary.wlBetter} / ${summary.events}` : "—"} tone="band" />
            <Summary k="Avg. kept · standard" v={data ? `${summary.avgStdKeptPct.toFixed(0)}%` : "—"} sub="of collateral" />
            <Summary k="Avg. kept · Wickless" v={data ? `${summary.avgWlKeptPct.toFixed(0)}%` : "—"} sub="of collateral" tone="band" />
          </div>
          <Takeaway params={params} summary={summary} ready={Boolean(data)} />
        </div>
      </div>

      {/* Chart + events */}
      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_400px]">
        <div data-label={current ? `sol/usdt · 1m · ${current.ev.date}` : "chart"} className="frame frame-signal min-w-0">
          {!data ? (
            <div className="flex h-[560px] items-center justify-center gap-2 text-[13px] text-fg-3">
              {error ? `Couldn't load the price history (${error}).` : (
                <>
                  <Spinner /> Loading 10,000 minutes of price history
                </>
              )}
            </div>
          ) : current ? (
            <EventDetail key={current.ev.id} ev={current.ev} r={current.r} params={params} />
          ) : null}
        </div>

        <div data-label="events" className="frame min-w-0">
          <div className="grid grid-cols-[1fr_auto_auto] gap-3 border-b border-line px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-fg-3">
            <span>Day</span>
            <span className="w-[86px] text-right">Standard</span>
            <span className="w-[86px] text-right">Wickless</span>
          </div>
          <ul className="max-h-[560px] divide-y divide-line overflow-y-auto">
            {results.map(({ ev, r }) => {
              const on = current?.ev.id === ev.id;
              return (
                <li key={ev.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(ev.id)}
                    className={cx("grid w-full grid-cols-[1fr_auto_auto] items-center gap-3 px-4 py-3 text-left transition-colors", on ? "bg-band-soft" : "hover:bg-raised/60")}
                  >
                    <span className="min-w-0">
                      <span className={cx("flex items-center gap-2 text-[13.5px] font-semibold", on ? "text-band" : "text-fg")}>
                        {longDate(ev.date)}
                        {CONTEXT[ev.date] && <span className="border border-band-dim px-1 font-mono text-[9.5px] font-medium text-band">$19B DAY</span>}
                      </span>
                      <span className="mt-0.5 flex items-center gap-2 whitespace-nowrap font-mono text-[11px] text-fg-3">
                        <span className={ev.kind === "crash" ? "text-down" : "text-up"}>
                          {ev.dayMovePct > 0 ? "+" : ""}
                          {ev.dayMovePct.toFixed(1)}%
                        </span>
                        {ev.kind === "crash" ? "crash · long" : "squeeze · short"}
                      </span>
                    </span>
                    <span className={cx("w-[86px] text-right font-mono text-[12.5px]", r.std.liquidated ? "text-down" : "text-fg-2")}>
                      {r.std.liquidated ? "LIQUIDATED" : usd0(r.std.final)}
                    </span>
                    <span className={cx("w-[86px] text-right font-mono text-[12.5px] font-semibold", r.wl.final > r.std.final + 0.005 ? "text-band" : "text-fg-2")}>
                      {usd0(r.wl.final)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* Method */}
      <div data-label="method.md" className="frame mt-5 grid gap-6 p-6 text-[13.5px] leading-relaxed text-fg-2 md:grid-cols-3">
        <div>
          <div className="text-[14px] font-semibold text-fg">Data</div>
          <p className="mt-2">
            {data?.source ?? "Binance SOL/USDT 1-minute candles"}. Days are SOL&apos;s largest open-to-low drops and open-to-high
            rallies since January 2023, at least ten days apart. Production Wickless prices come from Pyth; Pyth&apos;s historical
            API needs a key, so the Atlas uses exchange candles.
          </p>
        </div>
        <div>
          <div className="text-[14px] font-semibold text-fg">Standard perp</div>
          <p className="mt-2">
            Liquidated the first minute its high or low crosses the price where equity falls to 5% of entry notional; it gets
            nothing back. Taker fee {ATLAS_DEFAULTS.takerFeeBps / 100}% on open and close.
          </p>
        </div>
        <div>
          <div className="text-[14px] font-semibold text-fg">Wickless</div>
          <p className="mt-2">
            Band sizing as on chain: size = w(P) × full size, PnL settled at each rebalance, {ATLAS_DEFAULTS.rebalanceFeeBps / 100}% fee on size
            changed. Each candle is walked open → high → low → close (low first on green candles) with a rebalance every {params.keeperStepPct}% of movement, so losses
            land on the worst print of the minute. Not modelled: funding, slippage, keeper outages, and the program&apos;s cap on re-levering
            after losses (which would make deep bands fare better than shown).
          </p>
        </div>
      </div>
    </div>
  );
}

function Summary({ k, v, sub, tone }: { k: string; v: string; sub?: string; tone?: "band" | "down" }) {
  return (
    <div className="bg-surface px-5 py-4">
      <div className="kicker !text-[10px]">{k}</div>
      <div className={cx("mt-2 font-mono text-[28px] font-bold leading-none tracking-tight", tone === "band" ? "glow-band text-band" : tone === "down" ? "text-down" : "text-fg")}>
        {v}
      </div>
      {sub && <div className="mt-1.5 font-mono text-[11px] text-fg-3">{sub}</div>}
    </div>
  );
}

function Takeaway({ params, summary, ready }: { params: AtlasParams; summary: ReturnType<typeof summarize>; ready: boolean }) {
  if (!ready) return <div data-label="reading" className="frame p-5 text-[13px] text-fg-3">Loading…</div>;
  const edge = summary.avgWlKeptPct - summary.avgStdKeptPct;
  const text =
    edge > 5
      ? `With ${params.leverage}x and a band ${params.nearPct}–${params.farPct}% from entry, Wickless kept ${edge.toFixed(0)} points more collateral on average than a standard perp across these days.`
      : edge < -5
        ? `This setting costs money: when the standard perp survives, cutting size inside the band gives up ${Math.abs(edge).toFixed(0)} points of collateral on average. Bands pay off when the alternative is liquidation.`
        : `On these days this setting ends roughly level with a standard perp. Move the band closer to entry, or raise leverage, to see where bands help.`;
  return (
    <div data-label="reading" className="frame flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
      <p className="max-w-[70ch] text-[14px] leading-relaxed text-fg">{text}</p>
      <ButtonLink href="/app" variant="primary" className="shrink-0">
        Try a band
      </ButtonLink>
    </div>
  );
}

function EventDetail({ ev, r, params }: { ev: AtlasData["events"][number]; r: AtlasResult; params: AtlasParams }) {
  const t = (i: number) => Math.floor(ev.t0 / 1000) + i * 60;
  const candles = useMemo<Candle[]>(() => ev.c.map((c, i) => ({ time: t(i), open: ev.o[i], high: ev.h[i], low: ev.l[i], close: c })), [ev]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = useMemo<LineSpec[]>(
    () => [
      { data: r.wl.series.map((v, i) => ({ time: t(i), value: v })), color: "#ffb224", title: "Wickless", pane: 1, area: true, precision: 0 },
      { data: r.std.series.map((v, i) => ({ time: t(i), value: v })), color: "#ff5a5f", title: "Standard", pane: 1, lineWidth: 1, precision: 0 },
    ],
    [ev, r] // eslint-disable-line react-hooks/exhaustive-deps
  );
  const priceLines = useMemo<PriceLineSpec[]>(
    () => [
      { price: r.entry, color: "#8b94a7", title: "Entry", style: "dotted" },
      { price: r.preview.hardLiqPrice, color: "#ff5a5f", title: "Std liq", style: "dashed" },
      { price: r.bandHigh, color: "#ffb224", title: r.isLong ? "Band start" : "Band end", style: "dashed" },
      { price: r.bandLow, color: "#ffb224", title: r.isLong ? "Band end" : "Band start", style: "dashed" },
    ],
    [r]
  );
  const band = useMemo(() => ({ low: r.bandLow, high: r.bandHigh }), [r]);
  const markers = useMemo<MarkerSpec[]>(() => {
    const m: MarkerSpec[] = [{ time: t(0), position: r.isLong ? "belowBar" : "aboveBar", color: "#8b94a7", shape: r.isLong ? "arrowUp" : "arrowDown", text: r.isLong ? "Long" : "Short" }];
    if (r.std.liquidated) m.push({ time: t(r.std.liqIdx), position: r.isLong ? "belowBar" : "aboveBar", color: "#ff5a5f", shape: "square", text: "Std liquidated" });
    return m.sort((a, b) => a.time - b.time);
  }, [ev, r]); // eslint-disable-line react-hooks/exhaustive-deps
  const panes = useMemo(() => [3, 1.25], []);
  const kept = (v: number) => `${((v / params.collateral) * 100).toFixed(0)}%`;

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[17px] font-bold text-fg">{longDate(ev.date)}</span>
            <Tag tone={ev.kind === "crash" ? "down" : "up"}>{ev.kind === "crash" ? "crash · long" : "squeeze · short"}</Tag>
          </div>
          <div className="mt-1 font-mono text-[12px] text-fg-3">
            entry {px(r.entry)} → {r.isLong ? "low" : "high"} {px(r.extreme)} → exit {px(r.exit)} · {params.leverage}x · band {px(r.bandLow)}–{px(r.bandHigh)}
          </div>
          {CONTEXT[ev.date] && <div className="mt-2 max-w-[62ch] text-[12.5px] text-band">{CONTEXT[ev.date]}</div>}
        </div>
        <div className="grid grid-cols-2 gap-6 text-right">
          <div>
            <div className="kicker !text-[10px]">Standard perp</div>
            <div className={cx("mt-1 font-mono text-[20px] font-bold", r.std.liquidated ? "text-down" : "text-fg")}>{r.std.liquidated ? "LIQUIDATED" : usd0(r.std.final)}</div>
            <div className="font-mono text-[11px] text-fg-3">{r.std.liquidated ? `at ${px(r.preview.hardLiqPrice)}` : `${kept(r.std.final)} kept`}</div>
          </div>
          <div>
            <div className="kicker !text-[10px] !text-band">Wickless</div>
            <div className="mt-1 font-mono text-[20px] font-bold text-band">{usd0(r.wl.final)}</div>
            <div className="font-mono text-[11px] text-fg-3">
              {kept(r.wl.final)} kept · {r.wl.rebalances} rebalances · {usd0(r.wl.fees)} fees
            </div>
          </div>
        </div>
      </div>
      <div className="px-2 pb-2 pt-3 sm:px-3">
        <TradingChart height={500} candles={candles} lines={lines} priceLines={priceLines} band={band} markers={markers} panes={panes} precision={ev.c[0] >= 10 ? 2 : 3} />
        <div className="flex flex-wrap gap-x-5 gap-y-1 px-2 pt-2 font-mono text-[11px] text-fg-3">
          <span>Top: SOL/USDT 1-minute candles, band shaded</span>
          <span>Bottom: equity in USDC · <span className="text-band">Wickless</span> · <span className="text-down">standard</span></span>
          <span>All times UTC</span>
        </div>
      </div>
    </div>
  );
}
