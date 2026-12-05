"use client";

import React, { useEffect, useMemo, useState } from "react";
import { formatPrice } from "../../lib/band-math";
import type { PerpMarketView } from "../../lib/types";
import { Panel, Spinner, Tag, cx } from "../ui";
import { TradingChart, type Candle, type PriceLineSpec } from "./TradingChart";

const INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;
type Interval = (typeof INTERVALS)[number];

export interface ChartOverlay {
  entry: number;
  bandLow: number;
  bandHigh: number;
  hardLiq?: number;
  label: string;
}

/**
 * Candles for the market's underlying. Overlays (band, entry, liquidation) are drawn only when the
 * market is priced by Pyth, so the levels line up with the candles; a test-oracle market shows the
 * candles as a reference only.
 */
export function MarketChart({ market, overlay }: { market: PerpMarketView; overlay: ChartOverlay | null }) {
  const [interval, setInterval_] = useState<Interval>("15m");
  const [state, setState] = useState<{ key: string; candles: Candle[]; source: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = `${market.symbol}:${interval}`;

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch(`/api/candles?symbol=${market.symbol}&interval=${interval}`, { cache: "no-store" })
        .then(async (r) => {
          const j = await r.json();
          if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
          return j as { candles: Candle[]; source: string };
        })
        .then((j) => {
          if (cancelled) return;
          setState({ key, candles: j.candles, source: j.source });
          setError(null);
        })
        .catch((e: Error) => !cancelled && setError(e.message));
    void load();
    const id = window.setInterval(load, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [market.symbol, interval, key]);

  const aligned = market.oracleSource === "pyth";
  const candles = state?.key === key ? state.candles : null;
  const priceLines = useMemo<PriceLineSpec[]>(() => {
    if (!aligned || !overlay) return [];
    const lines: PriceLineSpec[] = [
      { price: overlay.entry, color: "#8b94a7", title: "Entry", style: "dotted" },
      { price: overlay.bandHigh, color: "#ffb224", title: "Band", style: "dashed" },
      { price: overlay.bandLow, color: "#ffb224", title: "Band", style: "dashed" },
    ];
    if (overlay.hardLiq) lines.push({ price: overlay.hardLiq, color: "#ff5a5f", title: "Std liq", style: "dashed" });
    return lines;
  }, [aligned, overlay]);
  const band = useMemo(() => (aligned && overlay ? { low: overlay.bandLow, high: overlay.bandHigh } : undefined), [aligned, overlay]);
  const precision = market.price >= 1000 ? 1 : market.price >= 10 ? 2 : 4;

  return (
    <Panel
      label="chart"
      title={
        <span className="flex items-center gap-2">
          {market.symbol.replace("-PERP", "")}/USD
          {!aligned && <span className="max-sm:hidden"><Tag>Reference</Tag></span>}
        </span>
      }
      actions={
        <div className="flex border border-line-strong max-sm:-mr-1">
          {INTERVALS.map((iv) => (
            <button
              key={iv}
              type="button"
              onClick={() => setInterval_(iv)}
              className={cx(
                "h-7 px-1.5 font-mono text-[11px] sm:px-2.5 transition-colors [&:not(:first-child)]:border-l [&:not(:first-child)]:border-line-strong",
                interval === iv ? "bg-band-soft text-band" : "text-fg-3 hover:text-fg-2"
              )}
            >
              {iv}
            </button>
          ))}
        </div>
      }
      bodyClassName=""
    >
      {candles ? (
        <div className="px-2 pt-2">
          <TradingChart height={340} className="max-md:!h-[240px]" candles={candles} priceLines={priceLines} band={band} precision={precision} intraday={interval !== "1d"} />
        </div>
      ) : (
        <div className="flex h-[340px] items-center justify-center gap-2 text-[13px] text-fg-3 max-md:h-[240px]">
          {error ? `Market data unavailable: ${error}` : (
            <>
              <Spinner /> Loading candles
            </>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-2 font-mono text-[11px] text-fg-3">
        <span>{state?.source ?? "Binance"} · reference market data</span>
        <span>
          {aligned
            ? overlay
              ? `Showing ${overlay.label}`
              : "Select a position or set a band to see it on the chart"
            : `This market settles on a test oracle at ${formatPrice(market.price)}; levels aren't drawn on real candles`}
        </span>
      </div>
    </Panel>
  );
}
