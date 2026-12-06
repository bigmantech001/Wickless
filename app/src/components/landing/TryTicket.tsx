"use client";

import React, { useState } from "react";
import { computeSmartBand, formatPrice, formatUsd, shortAddress } from "../../lib/band-math";
import { errorMessage, postJson } from "../../lib/client";
import { clusterLabel, explorerUrl } from "../../lib/explorer";
import type { PerpMarketView, WicklessOverview } from "../../lib/types";
import { Button, ButtonLink, Segmented, Spinner, cx } from "../ui";

const COLLATERAL = 100;
const LEVERAGES = [3, 5, 10] as const;

interface TryResult {
  signature: string;
  positionId: number;
  positionAddress: string;
  symbol: string;
  isLong: boolean;
  leverage: number;
  notional: number;
  entryPrice: number;
  bandLow: number;
  bandHigh: number;
}

/**
 * Hero quick trade: one click opens a real $100 band position on chain from the shared demo
 * account. Falls back to a plain "launch the app" card where the server has no demo key.
 */
export function TryTicket({ live, className }: { live: WicklessOverview | null; className?: string }) {
  const markets = live?.online ? live.markets.filter((m) => !m.paused) : [];
  const canTry = Boolean(live?.online && live.features.demoTrading && markets.length > 0);

  return (
    <div id="try" data-label={live ? `try it · live on ${clusterLabel(live.cluster).toLowerCase()}` : "try it"} className={cx("frame frame-signal scroll-mt-24 bg-surface/70", className)}>
      {!live ? (
        <div className="flex h-[300px] items-center justify-center gap-2 font-mono text-[12px] text-fg-3">
          <Spinner /> Connecting to Solana…
        </div>
      ) : canTry ? (
        <Ticket live={live} markets={markets} />
      ) : (
        <Unavailable live={live} />
      )}
    </div>
  );
}

function Ticket({ live, markets }: { live: WicklessOverview; markets: PerpMarketView[] }) {
  const [symbol, setSymbol] = useState(markets[0].symbol);
  const [isLong, setIsLong] = useState(true);
  const [leverage, setLeverage] = useState<(typeof LEVERAGES)[number]>(5);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TryResult | null>(null);

  const market = markets.find((m) => m.symbol === symbol) ?? markets[0];
  const lev = Math.min(leverage, market.maxLeverage);
  const band = computeSmartBand(market.price, isLong, lev);

  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await postJson<TryResult>("/api/try", { symbol: market.symbol, isLong, leverage }));
    } catch (err) {
      setError(errorMessage(err, "The trade did not go through"));
    } finally {
      setBusy(false);
    }
  };

  if (result) return <Receipt live={live} result={result} market={markets.find((m) => m.symbol === result.symbol)} onAgain={() => setResult(null)} />;

  return (
    <div className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <Segmented size="sm" value={market.symbol} onChange={setSymbol} options={markets.map((m) => ({ value: m.symbol, label: m.symbol }))} />
        <div className="text-right">
          <div className="font-mono text-[20px] font-bold tracking-tight text-fg">{formatPrice(market.price)}</div>
          <div className="flex items-center justify-end gap-1.5 font-mono text-[10.5px] text-fg-3">
            <span className={cx("led", market.priceStale ? "led-off" : "led-on")} />
            {market.oracleSource === "pyth" ? "pyth" : "oracle"} · {market.priceStale ? "refreshing" : "live"}
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Segmented
          value={isLong ? "long" : "short"}
          onChange={(v) => setIsLong(v === "long")}
          options={[
            { value: "long", label: "Long", tone: "up" },
            { value: "short", label: "Short", tone: "down" },
          ]}
        />
        <Segmented
          value={String(leverage)}
          onChange={(v) => setLeverage(Number(v) as (typeof LEVERAGES)[number])}
          options={LEVERAGES.filter((l) => l <= market.maxLeverage).map((l) => ({ value: String(l), label: `${l}x` }))}
        />
      </div>

      <div className="mt-4 space-y-2 font-mono text-[12.5px]">
        <Line k="You put in" v={`${formatUsd(COLLATERAL)} test USDC`} />
        <Line k="Position" v={`${formatUsd(COLLATERAL * lev, 0)} ${isLong ? "long" : "short"}`} />
        <Line k="Band (auto)" v={`${formatPrice(band.bandLow)} – ${formatPrice(band.bandHigh)}`} tone="text-band" />
      </div>

      <BandSketch price={market.price} low={band.bandLow} high={band.bandHigh} isLong={isLong} />

      <Button variant="primary" size="lg" className="mt-4 w-full" onClick={open} disabled={busy || market.priceStale}>
        {busy ? (
          <>
            <Spinner /> Opening on chain…
          </>
        ) : (
          "Open band position · no wallet"
        )}
      </Button>
      {error && <p className="mt-2 text-[12.5px] leading-snug text-down">{error}</p>}
      <p className="mt-2.5 font-mono text-[10.5px] leading-relaxed text-fg-3">
        Signed by a shared demo account on {clusterLabel(live.cluster).toLowerCase()} · real transaction, test money
      </p>
    </div>
  );
}

function Receipt({ live, result, market, onAgain }: { live: WicklessOverview; result: TryResult; market?: PerpMarketView; onAgain: () => void }) {
  const price = market?.price ?? result.entryPrice;
  // How far price is from the edge where the band starts shrinking the position.
  const edge = result.isLong ? result.bandHigh : result.bandLow;
  const distance = Math.abs(price - edge) / price;
  const reach = Math.max(0, Math.min(1, distance / 0.35));

  return (
    <div className="p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center bg-up/15 font-mono text-[13px] text-up">✓</span>
        <span className="text-[16px] font-semibold">Opened on chain</span>
        <a
          href={explorerUrl("tx", result.signature, live.cluster, live.rpcUrl)}
          target="_blank"
          rel="noreferrer"
          className="ml-auto font-mono text-[11px] text-fg-3 transition-colors hover:text-band"
        >
          tx {shortAddress(result.signature)} ↗
        </a>
      </div>

      <div className="mt-4 space-y-2 font-mono text-[12.5px]">
        <Line k="Position" v={`${result.symbol} ${result.isLong ? "long" : "short"} ${result.leverage}x · #${result.positionId}`} />
        <Line k="Size" v={`${formatUsd(result.notional, 0)} at ${formatPrice(result.entryPrice)}`} />
        <Line k="Band" v={`${formatPrice(result.bandLow)} – ${formatPrice(result.bandHigh)}`} tone="text-band" />
      </div>

      <div className="mt-4">
        <div className="flex justify-between font-mono text-[10.5px] uppercase tracking-[0.12em] text-fg-3">
          <span>price {formatPrice(price)}</span>
          <span className="text-band">band {(distance * 100).toFixed(1)}% away</span>
        </div>
        <div className="mt-1.5 flex h-2 border border-line bg-canvas">
          <div className="h-full bg-band/70" style={{ width: `${(1 - reach) * 100}%` }} />
        </div>
        <p className="mt-2 text-[12.5px] leading-snug text-fg-2">
          A wick into the band shrinks this position step by step instead of liquidating it. The replay shows one on a test market.
        </p>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <ButtonLink href="/app?tab=replay" variant="primary">
          Watch a wick replay →
        </ButtonLink>
        <ButtonLink href={`/app?market=${encodeURIComponent(result.symbol)}&position=${result.positionAddress}`}>Manage in app →</ButtonLink>
      </div>
      <button type="button" onClick={onAgain} className="mt-3 font-mono text-[11px] text-fg-3 transition-colors hover:text-band">
        ↺ open another
      </button>
    </div>
  );
}

function Unavailable({ live }: { live: WicklessOverview }) {
  return (
    <div className="p-5">
      <div className="flex items-center gap-2 font-mono text-[12px] text-fg-2">
        <span className={cx("led", live.online ? "led-on" : "led-off")} />
        Solana {clusterLabel(live.cluster).toLowerCase()} {live.online ? `· slot ${live.slot.toLocaleString("en-US")}` : "· offline"}
      </div>
      <p className="mt-3 text-[14px] leading-relaxed text-fg-2">
        {live.online ? "Connect a wallet in the app to open a band position." : "The network is not answering right now. The simulation below shows the idea."}
      </p>
      <ButtonLink href="/app" variant="primary" size="lg" className="mt-4 w-full">
        Launch app
      </ButtonLink>
    </div>
  );
}

function Line({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[10.5px] uppercase tracking-[0.12em] text-fg-3">{k}</span>
      <span className={cx("text-right", tone ?? "text-fg")}>{v}</span>
    </div>
  );
}

/** Size held across prices: full outside the band, ramping to zero across it. */
function BandSketch({ price, low, high, isLong }: { price: number; low: number; high: number; isLong: boolean }) {
  const W = 300;
  const H = 46;
  const bars = 30;
  const span = Math.abs(price - (isLong ? low : high)) * 1.25 || price * 0.1;
  const from = isLong ? price - span : price - span * 0.2;
  const to = isLong ? price + span * 0.2 : price + span;
  const x = (p: number) => ((p - from) / (to - from)) * W;
  const weight = (p: number) => {
    if (p <= low) return isLong ? 0 : 1;
    if (p >= high) return isLong ? 1 : 0;
    const t = (p - low) / (high - low);
    return isLong ? t : 1 - t;
  };
  return (
    <div className="mt-4">
      <svg viewBox={`0 0 ${W} ${H + 12}`} className="block h-auto w-full" role="img" aria-label="Position size across prices">
        <rect x={x(low)} y={0} width={Math.max(2, x(high) - x(low))} height={H} fill="var(--color-band-soft)" />
        {Array.from({ length: bars }, (_, i) => {
          const p = from + ((i + 0.5) / bars) * (to - from);
          const h = Math.max(1.5, weight(p) * (H - 8));
          const inBand = p > low && p < high;
          return <rect key={i} x={(i / bars) * W + 1.5} y={H - h} width={W / bars - 3} height={h} fill={inBand ? "var(--color-band)" : "var(--color-fg-3)"} opacity={inBand ? 0.9 : 0.5} />;
        })}
        <line x1={x(price)} x2={x(price)} y1={0} y2={H} stroke="var(--color-fg)" strokeWidth={1.5} />
        <text x={x(price)} y={H + 11} textAnchor="middle" fontSize={9} fontFamily="var(--font-mono)" fill="var(--color-fg-2)">
          now
        </text>
      </svg>
      <div className="mt-1 font-mono text-[10.5px] text-fg-3">size held at each price · shrinks inside the band, regrows when price returns</div>
    </div>
  );
}
