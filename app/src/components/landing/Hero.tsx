"use client";

import React, { useEffect, useRef, useState } from "react";
import type { WicklessOverview } from "../../lib/types";
import { ButtonLink, Tag, cx } from "../ui";
import { FRAMES, HARD_LIQ, HIGH, LIQ_FRAME, LOW, MAX_QTY, weight } from "./flash-wick";
import { StatusLine } from "./live";
import { TryTicket } from "./TryTicket";

const usd = (v: number) => `$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/* ------------------------------------------------------------------ shared */

function Eyebrow({ center }: { center?: boolean }) {
  return (
    <div className={cx("flex flex-wrap items-center gap-x-4 gap-y-2", center && "justify-center")}>
      <Tag tone="band">Solana perps</Tag>
      <span className="font-mono text-[11.5px] uppercase tracking-[0.14em] text-fg-3">
        soft liquidation <span className="text-band">/</span> band positions <span className="text-band">/</span> pyth-priced
      </span>
    </div>
  );
}

function Ctas({ center }: { center?: boolean }) {
  return (
    <div className={cx("flex flex-wrap items-center gap-3", center && "justify-center")}>
      <ButtonLink href="/app" variant="primary" size="lg">
        Launch app
      </ButtonLink>
      <ButtonLink href="/app?tab=replay" size="lg">
        Run a wick on-chain
      </ButtonLink>
      <a href="#mechanism" className="px-2 font-mono text-[12.5px] text-fg-3 transition-colors hover:text-band">
        how it works ↓
      </a>
    </div>
  );
}

const LEDE = (
  <>
    On a normal perp, one wick through your liquidation price closes the whole position, takes what&apos;s left of the margin,
    and the bounce happens without you. On Wickless you set a <b className="font-semibold text-fg">price band</b> instead.
    Inside it the position shrinks step by step, and if price comes back it grows back to full size.
  </>
);

/** Steps a cursor through the shared flash-wick frames, holding the last frame before looping. */
function useFrameClock(ms: number, hold = 10) {
  const [i, setI] = useState(0);
  const cursor = useRef(0);
  useEffect(() => {
    const id = window.setInterval(() => {
      cursor.current = cursor.current + 1 >= FRAMES.length + hold ? 0 : cursor.current + 1;
      setI(cursor.current);
    }, ms);
    return () => window.clearInterval(id);
  }, [ms, hold]);
  return Math.min(i, FRAMES.length - 1);
}

/* ================================================================ hero */

const LANE_W = 1000;
const LANE_H = 150;
const lx = (k: number) => (k / (FRAMES.length - 1)) * LANE_W;
const ly = (p: number) => 10 + ((204 - p) / (204 - 160)) * (LANE_H - 20);
const pathOf = (from: number, to: number) =>
  FRAMES.slice(from, to + 1)
    .map((f, k) => `${k ? "L" : "M"}${lx(from + k).toFixed(1)},${ly(f.price).toFixed(1)}`)
    .join(" ");

export function Hero({ live }: { live: WicklessOverview | null }) {
  const idx = useFrameClock(380);
  const f = FRAMES[idx];
  const liq = idx >= LIQ_FRAME;
  const w = weight(f.price);

  return (
    <header className="wrap pb-16 pt-12 sm:pt-16" data-hero>
      <Eyebrow />
      <h1 className="mt-7 text-[clamp(48px,9vw,128px)] font-extrabold leading-[0.9] tracking-[-0.05em] text-fg">
        Same wick.
        <br />
        <span className="glow-band text-band">Different ending.</span>
      </h1>
      {/* Phones: copy, then the trade ticket, then the CTAs. Desktop: copy and CTAs left, ticket right. */}
      <div className="mt-10 grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
        <div className="max-lg:contents lg:col-span-7 lg:pt-2">
          <p className="max-w-[60ch] text-[17px] leading-relaxed text-fg-2 max-lg:order-1 sm:text-[18px]">{LEDE}</p>
          <div className="max-lg:order-3 lg:mt-8">
            <Ctas />
          </div>
          <StatusLine data={live} className="border-t border-line pt-5 max-lg:order-4 lg:mt-8" />
        </div>
        <TryTicket live={live} className="max-lg:order-2 lg:col-span-5" />
      </div>

      <div data-hero-widget data-label="same price path · two positions" className="frame frame-signal mt-14">
        {/* Lane A: standard perp */}
        <div className="grid border-b border-line md:grid-cols-[240px_minmax(0,1fr)]">
          <div className={cx("border-b border-line px-5 py-4 md:border-b-0 md:border-r", liq && "bg-[#16080a]")}>
            <div className={cx("kicker !text-[10px]", liq && "!text-down")}>Lane A · standard perp</div>
            <div className={cx("mt-2 font-mono text-[26px] font-bold tracking-tight", liq ? "text-down" : "text-fg")}>
              {liq ? "LIQUIDATED" : usd(f.hardEquity)}
            </div>
            <div className="mt-1 font-mono text-[11px] text-fg-3">{liq ? "closed at the wick · $0 back" : "full size until $170"}</div>
          </div>
          <div className="relative px-3 py-2">
            <svg viewBox={`0 0 ${LANE_W} ${LANE_H}`} className="block h-auto w-full" role="img" aria-label="Standard perp lane">
              <line x1={0} x2={LANE_W} y1={ly(HARD_LIQ)} y2={ly(HARD_LIQ)} stroke="var(--color-down)" strokeOpacity={0.7} strokeDasharray="6 5" />
              <text x={6} y={ly(HARD_LIQ) - 6} fontSize={11} fontFamily="var(--font-mono)" fill="var(--color-down)" letterSpacing="1.2">
                LIQUIDATION $170
              </text>
              {liq ? (
                <>
                  <path d={pathOf(0, LIQ_FRAME)} fill="none" stroke="var(--color-fg)" strokeWidth={2} />
                  {/* The bounce it missed */}
                  <path d={pathOf(LIQ_FRAME, idx)} fill="none" stroke="var(--color-fg-3)" strokeWidth={1.5} strokeDasharray="3 4" />
                  {idx > LIQ_FRAME + 6 && (
                    <text x={lx(idx) - 6} y={ly(FRAMES[idx].price) - 10} textAnchor="end" fontSize={11} fontFamily="var(--font-mono)" fill="var(--color-fg-3)">
                      the bounce it missed
                    </text>
                  )}
                  <g transform={`translate(${lx(LIQ_FRAME)},${ly(FRAMES[LIQ_FRAME].price)})`}>
                    <circle r={9} fill="var(--color-surface)" stroke="var(--color-down)" strokeWidth={1.5} />
                    <path d="M-4,-4 L4,4 M4,-4 L-4,4" stroke="var(--color-down)" strokeWidth={1.6} />
                  </g>
                </>
              ) : (
                <>
                  <path d={pathOf(0, idx)} fill="none" stroke="var(--color-fg)" strokeWidth={2} />
                  <circle cx={lx(idx)} cy={ly(f.price)} r={4} fill="var(--color-fg)" />
                </>
              )}
            </svg>
          </div>
        </div>

        {/* Lane B: Wickless */}
        <div className="grid md:grid-cols-[240px_minmax(0,1fr)]">
          <div className="border-b border-line px-5 py-4 md:border-b-0 md:border-r">
            <div className="kicker !text-[10px] !text-band">Lane B · Wickless</div>
            <div className="mt-2 font-mono text-[26px] font-bold tracking-tight text-fg">{usd(f.equity)}</div>
            <div className="mt-1 font-mono text-[11px] text-fg-3">
              size <span className="text-band">{(w * 100).toFixed(0)}%</span> · {(MAX_QTY * w).toFixed(2)} SOL
            </div>
          </div>
          <div className="relative px-3 py-2">
            <svg viewBox={`0 0 ${LANE_W} ${LANE_H + 26}`} className="block h-auto w-full" role="img" aria-label="Wickless lane">
              <rect x={0} y={ly(HIGH)} width={LANE_W} height={ly(LOW) - ly(HIGH)} fill="var(--color-band-soft)" />
              <line x1={0} x2={LANE_W} y1={ly(HIGH)} y2={ly(HIGH)} stroke="var(--color-band)" strokeOpacity={0.5} strokeDasharray="3 4" />
              <line x1={0} x2={LANE_W} y1={ly(LOW)} y2={ly(LOW)} stroke="var(--color-band)" strokeOpacity={0.5} strokeDasharray="3 4" />
              <text x={6} y={ly(HIGH) + 14} fontSize={11} fontFamily="var(--font-mono)" fill="var(--color-band)" letterSpacing="1.2">
                BAND $164–$180
              </text>
              <path d={pathOf(0, idx)} fill="none" stroke="var(--color-band)" strokeWidth={2} style={{ filter: "drop-shadow(0 0 5px rgba(255,178,36,.45))" }} />
              <circle cx={lx(idx)} cy={ly(f.price)} r={4.5} fill="var(--color-band)" style={{ filter: "drop-shadow(0 0 6px var(--color-band))" }} />
              {/* Size held, one bar per step */}
              {FRAMES.slice(0, idx + 1).map((fr, k) => {
                const h = weight(fr.price) * 18;
                return <rect key={k} x={lx(k) - 3} y={LANE_H + 22 - h} width={6} height={Math.max(1, h)} fill="var(--color-band)" opacity={0.75} />;
              })}
            </svg>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-3 font-mono text-[11px] text-fg-3">
          <span>
            Simulation · 5x long at $200 · $200 collateral in both lanes · bars show size held
          </span>
          <span>
            On-chain replay: <b className="text-band">$150.79</b> vs <b className="text-down">$0</b>
          </span>
        </div>
      </div>
    </header>
  );
}
