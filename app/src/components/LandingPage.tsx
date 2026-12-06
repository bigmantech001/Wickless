"use client";

import Image from "next/image";
import Link from "next/link";
import React, { useState } from "react";
import { BandDesigner } from "./landing/BandDesigner";
import { Hero } from "./landing/Hero";
import { Burger, MobileMenu } from "./landing/MobileMenu";
import { StatStrip, useLiveOverview } from "./landing/live";
import { useReveal } from "./landing/useReveal";
import { ButtonLink, Tag, Wordmark, cx } from "./ui";
import { shortAddress } from "../lib/band-math";

const REPO = "https://github.com/bigmantech001/Wickless";

const NAV = [
  ["Mechanism", "/#mechanism"],
  ["Designer", "/#designer"],
  ["Wick Atlas", "/atlas"],
  ["FAQ", "/#faq"],
  ["Docs", "/docs"],
] as const;

export function LandingPage() {
  const live = useLiveOverview();
  useReveal("#landing");

  return (
    <div id="landing" className="relative min-h-screen overflow-x-clip">
      <TopNav />

      {/* ------------------------------------------------------------- HERO */}
      <Hero live={live} />

      {/* -------------------------------------------------------- LIVE STRIP */}
      <div className="wrap pb-8">
        <div className="mb-4 flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-[0.14em] text-fg-3">
          <span className={cx("led", live?.online ? "led-on" : "led-off")} />
          {live?.online ? "Read from the program just now" : "Program numbers appear here when the app server is connected"}
        </div>
        <StatStrip data={live} />
      </div>

      {/* ----------------------------------------------------------- 01 PROBLEM */}
      <Section n="01" tag="problem" id="problem" title={<>A wick shouldn&apos;t close a correct trade.</>}
        intro="Liquidation is one price, applied all at once. That single line is responsible for most of the pain in leveraged trading, and it's mostly a design choice.">
        <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
          <div className="grid gap-5 sm:grid-cols-3 lg:grid-cols-1" data-reveal-group>
            <Problem k="The wick" text="Price touches your liquidation level for a few seconds. The position is gone at the worst print of the day, and the recovery belongs to someone else." />
            <Problem k="The penalty" text="Most venues close the entire position at once and charge a liquidation fee on top. Whatever margin was left is not coming back." />
            <Problem k="The cascade" text="Forced sells all hit the book at the same level, pushing price through the next cluster of liquidations. Wicks feed themselves." />
          </div>
          <div data-reveal-one data-label="replay.result · on-chain" className="frame frame-signal flex flex-col justify-between p-6 sm:p-8">
            <div>
              <div className="kicker">Same $200 · same 5x · same −17% wick</div>
              <div className="mt-6 grid grid-cols-2 gap-6">
                <div>
                  <div className="font-mono text-[12px] uppercase tracking-[0.1em] text-fg-3">Standard perp</div>
                  <div className="mt-2 font-mono text-[44px] font-bold leading-none tracking-tight text-down">$0</div>
                  <div className="mt-2 font-mono text-[11.5px] text-fg-3">liquidated at $170</div>
                </div>
                <div>
                  <div className="font-mono text-[12px] uppercase tracking-[0.1em] text-band">Wickless</div>
                  <div className="glow-band mt-2 font-mono text-[44px] font-bold leading-none tracking-tight text-band">$150.79</div>
                  <div className="mt-2 font-mono text-[11.5px] text-fg-3">paid out after recovery</div>
                </div>
              </div>
            </div>
            <div className="mt-8 space-y-3">
              <div className="kicker !text-[10px]">Collateral kept</div>
              {[
                ["Standard", 0, "bg-down"],
                ["Wickless", 75.4, "bg-band shadow-[0_0_12px_rgba(255,178,36,0.5)]"],
              ].map(([k, pct, tone]) => (
                <div key={k as string} className="grid grid-cols-[76px_1fr_48px] items-center gap-3 font-mono text-[11.5px]">
                  <span className="text-fg-3">{k}</span>
                  <span className="relative h-2.5 bg-raised">
                    <span className={cx("absolute inset-y-0 left-0", tone as string)} style={{ width: `${Math.max(0.6, pct as number)}%` }} />
                  </span>
                  <span className="text-right text-fg-2">{(pct as number).toFixed(0)}%</span>
                </div>
              ))}
            </div>
            <p className="mt-8 border-t border-line pt-4 text-[13px] leading-relaxed text-fg-2">
              Measured, not modeled: the app&apos;s replay runs the Wickless position on Solana devnet, on an isolated test-oracle market, and walks the price $200 →
              $166 → $196 in 16 transactions, each with a signature. The standard perp is computed from the same path.
            </p>
          </div>
        </div>
      </Section>

      {/* --------------------------------------------------------- 02 MECHANISM */}
      <Section n="02" tag="mechanism" id="mechanism" title="Your liquidation price becomes a band."
        intro="A Wickless position stores two prices instead of one. Between them, size follows a straight ramp, and anyone can push a position onto that ramp.">
        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4" data-reveal-group>
          <Step i="1" title="Pick a band" text="Below entry for a long, above it for a short. The app suggests one from your leverage; the program refuses bands whose worst case tops 92% of collateral, or that are narrower than 0.5%." />
          <Step i="2" title="Price enters" text="Keepers call rebalance_band. The position settles its PnL so far into USDC and shrinks to w(P) of full size, paying a small fee on the size changed." />
          <Step i="3" title="Price exits the bottom" text="Size reaches zero. What's left is your USDC, still in the position. No liquidator, no penalty, no auction." />
          <Step i="4" title="Price comes back" text="The same ramp adds size back as price recovers through the band. You are in the bounce instead of watching it." />
        </ol>
        <div data-reveal-one className="mt-5 grid gap-5 lg:grid-cols-[1.1fr_1fr]">
          <div data-label="band_weight.rs" className="frame p-6">
            <div className="kicker">Size as a function of price (long)</div>
            <pre className="mt-4 overflow-x-auto font-mono text-[14px] leading-7 text-fg sm:text-[15px]">
              <span className="text-band">w</span>(P) = clamp( (P − P<sub>low</sub>) / (P<sub>high</sub> − P<sub>low</sub>), 0, 1 ){"\n"}
              <span className="text-fg-3">size</span> = <span className="text-band">w</span>(P) × full size
            </pre>
            <table className="mt-5 w-full font-mono text-[12.5px]">
              <tbody className="divide-y divide-line">
                {[
                  ["P ≥ P_high", "100%", "full position, like any perp"],
                  ["halfway into the band", "50%", "half size, loss so far settled in USDC"],
                  ["P ≤ P_low", "0%", "flat, collateral left in USDC"],
                ].map(([a, b, c]) => (
                  <tr key={a}>
                    <td className="py-2 text-fg-2">{a}</td>
                    <td className="py-2 text-right font-semibold text-band">{b}</td>
                    <td className="hidden py-2 pl-6 text-right text-fg-3 sm:table-cell">{c}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div data-label="ramp" className="frame p-6">
            <Ramp />
          </div>
        </div>
      </Section>

      {/* ---------------------------------------------------------- 03 DESIGNER */}
      <Section n="03" tag="designer" id="designer" title="Design a band. See what the program would say."
        intro="This runs the same solvency check the app runs before it sends a transaction. Push leverage up or the band down until it refuses.">
        <div data-reveal-one>
          <BandDesigner />
        </div>
      </Section>

      {/* ---------------------------------------------------------- 04 OUTCOMES */}
      <Section n="04" tag="outcomes" id="outcomes" title="Same move, two positions, real transactions."
        intro="Three scripted paths, run against the program deployed on Solana devnet, on an isolated test-oracle market. $200 collateral at 5x on both sides; the standard perp uses 5% maintenance margin.">
        <div className="grid gap-5 lg:grid-cols-3" data-reveal-group>
          <Outcome
            name="Flash wick"
            path="$200 → $166 → $196"
            band="long · band $164–180"
            std={{ v: "$0", note: "liquidated at $170" }}
            wl={{ v: "$150.79", note: "rides the recovery" }}
            verdict="win"
          />
          <Outcome
            name="Crash through the band"
            path="$200 → $148, stays"
            band="long · band $164–180"
            std={{ v: "$0", note: "liquidated at $170" }}
            wl={{ v: "$36.99", note: "flat below $164, keeps the rest" }}
            verdict="win"
          />
          <Outcome
            name="Squeeze and fade"
            path="$200 → $228 → $190"
            band="short · band $216–232"
            std={{ v: "$250.00", note: "never hit $230 liquidation" }}
            wl={{ v: "$214.04", note: "cut size inside the band" }}
            verdict="cost"
          />
        </div>
        <p data-reveal-one className="mt-5 max-w-[78ch] text-[14px] leading-relaxed text-fg-2">
          The third row is the price of the insurance, and we show it on purpose: when a move enters the band but would never
          have reached the liquidation price, de-risking costs you part of the upside. Bands trade some of the good path for
          not losing everything on the bad one.
        </p>
      </Section>

      {/* ------------------------------------------------------------ 05 ATLAS */}
      <Section n="05" tag="wick atlas" id="atlas" title="Tested on SOL's worst days, minute by minute."
        intro="The Wick Atlas replays SOL's ten largest one-day crashes and four largest squeezes since 2023 (at least ten days apart) on real 1-minute candles, including October 10, 2025, the largest liquidation day on record.">
        <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div data-reveal-one data-label="atlas · 5x · band 2–4%" className="frame frame-signal p-6">
            {/* Figures from /atlas with its default "tight band" setting (lib/atlas.ts, public/atlas/sol.json). */}
            <div className="grid gap-px border border-line bg-line sm:grid-cols-2">
              {[
                ["Standard perp liquidated", "11 / 14", "text-down"],
                ["Wickless finished ahead", "11 / 14", "text-band glow-band"],
                ["Avg. collateral kept · standard", "16%", "text-fg"],
                ["Avg. collateral kept · Wickless", "64%", "text-band glow-band"],
              ].map(([k, v, tone]) => (
                <div key={k} className="bg-surface px-5 py-4">
                  <div className="kicker !text-[10px]">{k}</div>
                  <div className={cx("mt-2 font-mono text-[30px] font-bold leading-none tracking-tight", tone)}>{v}</div>
                </div>
              ))}
            </div>
            <p className="mt-5 text-[13.5px] leading-relaxed text-fg-2">
              Same entry, leverage and $1,000 collateral on both sides, opened six hours before each extreme and closed six hours after.
              Deep bands at high leverage don&apos;t survive 20%+ crashes, and the Atlas shows that too: change the settings and every
              number reruns.
            </p>
          </div>
          <div className="grid content-start gap-5" data-reveal-group>
            <div data-label="explore" className="frame frame-hover p-6">
              <div className="relative -mx-6 -mt-6 mb-5 h-48 overflow-hidden border-b border-line" aria-hidden>
                <Image
                  src="/images/wickless-atlas.webp"
                  alt=""
                  fill
                  sizes="(min-width: 1024px) 520px, 100vw"
                  className="object-cover object-[85%_80%] brightness-150"
                />
                <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(7,10,17,0)_55%,#070a11_100%)]" />
              </div>
              <div className="text-[17px] font-bold text-fg">Open the Atlas</div>
              <p className="mt-2 text-[13.5px] leading-relaxed text-fg-2">
                Candles, band, liquidation line and both equity curves for every event. Pick leverage, band and keeper cadence.
              </p>
              <ButtonLink href="/atlas" variant="primary" className="mt-5">
                Explore real crashes
              </ButtonLink>
            </div>
            <div data-label="method" className="frame p-6 font-mono text-[11.5px] leading-relaxed text-fg-3">
              Binance SOL/USDT 1-minute candles · program fee schedule · keeper rebalance every 0.5% move, losses taken at each
              minute&apos;s worst print · funding and slippage not modeled
            </div>
          </div>
        </div>
      </Section>

      {/* -------------------------------------------------------------- 06 RISK */}
      <Section n="06" tag="risk engine" id="risk" title="Guarantees enforced by the program, not the UI."
        intro="Everything below is a check in the Anchor program. A transaction that breaks one fails, whichever client sent it.">
        <div className="grid gap-px border border-line-strong bg-line sm:grid-cols-2 lg:grid-cols-4" data-reveal-group>
          <Guard code="MAX_BAND_RISK" title="92% solvency bound" text="A band is accepted only if running price through all of it, fees included, costs at most 92% of collateral." />
          <Guard code="payout cap" title="Winners can't drain traders" text="A payout is capped at the trader's own collateral plus LP capital. Other traders' collateral is never used." />
          <Guard code="min_lp_reserve_bps" title="Reserve on full size" text="LP withdrawals must leave a reserve against the larger side's full-size open interest, since bands can re-lever." />
          <Guard code="PriceUpdateV2" title="Pyth only on mainnet" text="Mainnet builds read only verified, owner- and feed-checked Pyth accounts. Manual prices exist only in demo builds." />
          <Guard code="max_price_age" title="Fresh, tight prices" text="Stale prices are rejected; updates with a confidence interval wider than the market's limit are ignored." />
          <Guard code="price_limit" title="Slippage limits" text="Opens carry a price limit; LP deposits and withdrawals carry minimum shares and minimum amount out." />
          <Guard code="set_paused" title="Pause without custody" text="The admin can pause new risk and tune parameters within hard-coded bounds. It cannot move funds, and exits are never paused." />
          <Guard code="dead shares" title="No empty-pool games" text="Each market is born with seed liquidity and 1 USDC of LP shares locked forever, so share prices can't be manipulated." />
        </div>
      </Section>

      {/* -------------------------------------------------------- 06 LIQUIDITY */}
      <Section n="07" tag="liquidity" id="liquidity" title="LPs are the other side of every band."
        intro="One USDC pool per market. Traders pay into it on every open, close and resize; it pays traders who win, up to its size.">
        <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
          <div data-reveal-one data-label="fee.flow" className="frame p-6">
            <FeeFlow />
          </div>
          <div className="grid gap-5" data-reveal-group>
            <Fact k="Earns" v="Taker fees + rebalance fees" text="On devnet: 0.05% on open and close, and 0.15% (SOL) or 0.10% (BTC) of every size change keepers make. The mainnet spec is 0.10% taker and 0.15–0.20% rebalance. Plus losing traders' collateral." />
            <Fact k="Priced at" v="Pool value, PnL marked" text="Shares price open positions at the oracle, so nobody can deposit or withdraw ahead of unrealized trader PnL." />
            <Fact k="Risk" v="LPs lose when traders win" text="During a move, part of the pool sits in the reserve and can't be withdrawn until open interest shrinks." />
          </div>
        </div>
      </Section>

      {/* ----------------------------------------------------------- 07 SOLANA */}
      <Section n="08" tag="why solana" id="solana" title="Gradual de-risking only works where small transactions are cheap."
        intro="A band is a liquidation spread over dozens of small trades. On most chains, the fees for those trades would cost more than the liquidation they replace.">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4" data-reveal-group>
          <Metric v="5,000" k="lamports base fee per signature" text="Keepers can resize every position whenever its weight moves, not once a day." />
          <Metric v="400ms" k="slot time" text="The ramp tracks price closely, so the realized path stays near the continuous worst case." />
          <Metric v="1 tx" k="price sync + rebalances" text="sync_price copies the latest posted Pyth price and the rebalances follow in the same transaction, so every resize uses the fresh mark." />
          <Metric v="0" k="permission needed" text="rebalance_band is open to anyone. The keeper batches up to six positions per transaction by default." />
        </div>
        <div data-reveal-one data-label="stack" className="frame mt-5 grid gap-px bg-line sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Program", "Anchor 0.31 · Rust"],
            ["Oracle", "Pyth · PriceUpdateV2 sponsored feeds"],
            ["Collateral", "SPL USDC · 6 decimals"],
            ["Program ID", live?.programId ? shortAddress(live.programId) : "—"],
          ].map(([k, v]) => (
            <div key={k} className="bg-surface px-5 py-4">
              <div className="kicker !text-[10px]">{k}</div>
              <div className="mt-1.5 font-mono text-[13px] text-fg">{v}</div>
            </div>
          ))}
        </div>
        <div data-reveal-one data-label="solana actions" className="frame frame-hover mt-5 grid items-center gap-5 p-6 md:grid-cols-[1fr_auto]">
          <div>
            <div className="text-[17px] font-bold text-fg">Open a band from a post on X.</div>
            <p className="mt-2 max-w-[70ch] text-[13.5px] leading-relaxed text-fg-2">
              Wickless ships a Solana Action. The /blink link unfurls into a card in Blink-aware wallets and clients (on X, with a Blink-enabled wallet extension) that opens a SOL
              band position in one signature, with a devnet faucet button for test USDC.
            </p>
          </div>
          <ButtonLink href="/blink" size="lg">
            See the Blink
          </ButtonLink>
        </div>
      </Section>

      {/* ------------------------------------------------------------ 08 LIMITS */}
      <Section n="09" tag="limitations" id="limits" title="What it doesn't do yet."
        intro="Written by us, before anyone has to find it. The full list is in the repository README.">
        <div data-reveal-one data-label="known_limitations.md" className="frame">
          <ul className="divide-y divide-line">
            {[
              ["Not audited", "The program has guarded-launch controls but no security audit. Anything deposited on mainnet is at risk until there is one."],
              ["No funding rate", "Lopsided open interest is bounded by caps and the reserve, but only priced by taker fees."],
              ["Keeper dependence", "A position de-levers only when a keeper rebalances it. If keepers stall or price gaps, the loss can exceed the band's worst case, up to the whole collateral. Equity never goes below zero."],
              ["Discrete steps", "The 92% check assumes a continuous move. In the on-chain replay a −26% crash in five steps loses 81.5% of collateral, against ~70% continuous."],
              ["Oracle latency", "Fills use the latest Pyth price within the market's max age. Short ages, fees and caps limit latency trading; they don't remove it."],
            ].map(([k, v], i) => (
              <li key={k} className="grid gap-2 px-6 py-4 sm:grid-cols-[48px_220px_1fr] sm:gap-6">
                <span className="font-mono text-[12px] text-band">0{i + 1}</span>
                <span className="text-[14px] font-semibold text-fg">{k}</span>
                <span className="text-[14px] leading-relaxed text-fg-2">{v}</span>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      {/* ---------------------------------------------------------- 10 NETWORKS */}
      <Section n="10" tag="networks" id="networks" title="Start on devnet. Treat mainnet as real."
        intro="The app has a network switch. Devnet is the default and it is where to try everything. Mainnet is where we plan to take Wickless next, and it comes with a warning you should read before you ever flip the switch.">
        <div className="grid gap-5 lg:grid-cols-2">
          <div data-reveal-one data-label="devnet · default" className="frame frame-signal flex flex-col p-6 sm:p-8">
            <div className="flex items-center gap-2.5 font-mono text-[11.5px] font-semibold uppercase tracking-[0.14em] text-band">
              <span className="led led-band" /> Devnet · start here
            </div>
            <h3 className="mt-4 text-[26px] font-extrabold leading-[1.08] tracking-[-0.025em] text-fg sm:text-[30px]">Free to try. Nothing to lose.</h3>
            <ul className="mt-5 space-y-3 text-[14.5px] leading-relaxed text-fg-2">
              {[
                ["No wallet needed", "A funded demo account opens real on-chain positions for you in one click."],
                ["Test USDC", "The faucet mints it for free. It has no value, so a bad trade costs nothing."],
                ["The whole product", "Live Pyth prices on SOL and BTC, liquidity pools, and the wick replay on chain."],
              ].map(([k, v]) => (
                <li key={k} className="flex gap-3">
                  <span aria-hidden className="mt-[8px] h-2 w-2 shrink-0 bg-band shadow-[0_0_8px_var(--color-band)]" />
                  <span>
                    <b className="font-semibold text-fg">{k}.</b> {v}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex flex-wrap gap-3 pt-8">
              <ButtonLink href="/#try" variant="primary" size="lg">
                Open a band on devnet
              </ButtonLink>
              <ButtonLink href="/app" size="lg">
                Launch app
              </ButtonLink>
            </div>
          </div>

          <div data-reveal-one data-label="mainnet · real funds" className="frame flex flex-col !border-down/50 bg-[linear-gradient(180deg,rgba(255,90,95,0.07),transparent_45%)] p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-[11.5px] font-semibold uppercase tracking-[0.14em] text-down">
              <span className="flex items-center gap-2.5">
                <span aria-hidden className="h-2 w-2 bg-down shadow-[0_0_8px_var(--color-down)]" /> Mainnet · real funds
              </span>
              <span className="border border-down/50 px-2 py-0.5 text-[10px] tracking-[0.12em]">Beta not open yet</span>
            </div>
            <h3 className="mt-4 text-[26px] font-extrabold leading-[1.08] tracking-[-0.025em] text-fg sm:text-[30px]">Real money. Read this first.</h3>
            <p className="mt-4 text-[14.5px] leading-relaxed text-fg-2">
              We plan to take Wickless to mainnet as a capped beta: small position limits, real USDC and a pause switch. When that opens, the
              same warning appears in the app every time you switch networks.
            </p>
            <ul className="mt-5 space-y-3 text-[14.5px] leading-relaxed text-fg-2">
              {[
                ["You can lose everything you deposit", "Losses on mainnet are permanent. Nobody can reverse a transaction."],
                ["The program is unaudited", "It has tests and guarded-launch limits, but no security audit. A bug could lose funds."],
                ["A band is not a guarantee", "It shrinks a position through a wick. A move through the whole band takes most of the collateral."],
                ["No demo account", "Your own wallet signs and pays for every transaction."],
              ].map(([k, v]) => (
                <li key={k} className="flex gap-3">
                  <span aria-hidden className="mt-[8px] h-2 w-2 shrink-0 bg-down shadow-[0_0_8px_var(--color-down)]" />
                  <span>
                    <b className="font-semibold text-fg">{k}.</b> {v}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-auto pt-8 font-mono text-[12px] uppercase tracking-[0.1em] text-fg-3">If you are here to see how it works, stay on devnet.</p>
          </div>
        </div>
      </Section>

      {/* --------------------------------------------------------------- 11 FAQ */}
      <Section n="11" tag="faq" id="faq" title="Questions">
        <Faq />
      </Section>

      {/* ---------------------------------------------------------------- CTA */}
      <section className="wrap pb-20 pt-6">
        <div data-reveal="zoom" data-label="next" className="frame frame-signal relative">
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
            <Image
              src="/images/wickless-cta.webp"
              alt=""
              fill
              sizes="(min-width: 1340px) 1316px, 100vw"
              className="object-cover object-[78%_50%] opacity-60 sm:opacity-100"
            />
            <div className="absolute inset-0 bg-[linear-gradient(90deg,#070a11_0%,rgba(7,10,17,0.85)_38%,rgba(7,10,17,0)_70%)]" />
            <div className="absolute inset-0 bg-canvas/55 sm:hidden" />
          </div>
          <div className="relative max-w-[700px] px-6 py-16 sm:px-12 sm:py-24">
            <div className="kicker !text-band">Live on Solana devnet · funded demo account included</div>
            <h2 className="mt-4 text-[clamp(32px,5vw,60px)] font-extrabold leading-[1] tracking-[-0.035em] text-fg">
              <span className="block">Open a band.</span>
              <span className="block">Then try to wick it.</span>
            </h2>
            <p className="mt-5 max-w-[48ch] text-[16px] text-fg-2">
              The app runs on Solana devnet with a shared demo account, a test-USDC faucet and the on-chain wick replay. No wallet needed to look around.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/app" variant="primary" size="lg">
                Launch app
              </ButtonLink>
              <ButtonLink href={REPO} target="_blank" rel="noreferrer" size="lg">
                Read the code
              </ButtonLink>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}

/* ======================================================================= */

export function TopNav() {
  const [menu, setMenu] = useState(false);
  return (
    <>
    <nav className="sticky top-0 z-40 border-b border-line bg-canvas/80 backdrop-blur-md">
      <div className="wrap-head flex h-16 items-center justify-between gap-6">
        <Link href="/" aria-label="Wickless home" className="shrink-0">
          <Wordmark sub="soft-liquidation perps" />
        </Link>
        <div className="hidden items-center gap-1 lg:flex">
          {NAV.map(([label, href]) => (
            <a key={href} href={href} className="px-3 py-2 font-mono text-[12px] text-fg-2 transition-colors hover:text-band">
              {label}
            </a>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden sm:inline-flex">
            <ButtonLink href={REPO} target="_blank" rel="noreferrer" variant="ghost">
              GitHub
            </ButtonLink>
          </span>
          {/* Below lg the burger menu carries "Launch app"; the top bar keeps only the burger. */}
          <span className="hidden lg:inline-flex">
            <ButtonLink href="/app" variant="primary">
              Launch app
            </ButtonLink>
          </span>
          <Burger open={menu} onClick={() => setMenu((m) => !m)} />
        </div>
      </div>
    </nav>
    <MobileMenu links={NAV} repo={REPO} open={menu} onClose={() => setMenu(false)} />
    </>
  );
}

function Section({
  n,
  tag,
  id,
  title,
  intro,
  children,
}: {
  n: string;
  tag: string;
  id: string;
  title: React.ReactNode;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} data-section className="wrap scroll-mt-20 py-14 sm:py-20">
      <div data-head className="mb-10 sm:mb-14">
        <div className="flex items-center gap-3 font-mono text-[12px] uppercase tracking-[0.16em]">
          <span className="text-band">[{n}]</span>
          <span className="text-fg-3">/ {tag}</span>
          <span className="inline-block h-3 w-[7px] animate-blink bg-band" aria-hidden />
          <span className="h-px flex-1 bg-gradient-to-r from-line-strong to-transparent" aria-hidden />
        </div>
        <h2 className="mt-5 max-w-[22ch] text-[clamp(30px,4.4vw,54px)] font-extrabold leading-[1.02] tracking-[-0.035em] text-fg">{title}</h2>
        {intro && <p className="mt-5 max-w-[64ch] text-[16px] leading-relaxed text-fg-2 sm:text-[17px]">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

function Problem({ k, text }: { k: string; text: string }) {
  return (
    <div data-label={k.toLowerCase().replace(" ", "_")} className="frame frame-hover p-5">
      <div className="flex items-center gap-2.5">
        <span className="h-2 w-2 bg-down shadow-[0_0_8px_var(--color-down)]" />
        <span className="text-[16px] font-bold text-fg">{k}</span>
      </div>
      <p className="mt-2.5 text-[14px] leading-relaxed text-fg-2">{text}</p>
    </div>
  );
}

function Step({ i, title, text }: { i: string; title: string; text: string }) {
  return (
    <li data-label={`step ${i}`} className="frame frame-hover flex flex-col p-5">
      <span className="font-mono text-[40px] font-bold leading-none text-band-dim">0{i}</span>
      <span className="mt-4 text-[17px] font-bold text-fg">{title}</span>
      <p className="mt-2 text-[14px] leading-relaxed text-fg-2">{text}</p>
    </li>
  );
}

/** Size vs price: the cliff of a standard perp against the Wickless ramp. */
function Ramp() {
  const W = 520;
  const H = 230;
  const L = 34;
  const B = 196;
  const T = 26;
  const x = (p: number) => L + ((p - 150) / (210 - 150)) * (W - L - 10);
  const y = (w: number) => B - w * (B - T);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="kicker">Position size vs price · 5x long at $200</div>
        <div className="flex gap-4 font-mono text-[11px]">
          <span className="flex items-center gap-1.5 text-band">
            <span className="h-0.5 w-4 bg-band" /> Wickless
          </span>
          <span className="flex items-center gap-1.5 text-down">
            <span className="h-0.5 w-4 border-t border-dashed border-down" /> Standard
          </span>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block h-auto w-full" role="img" aria-label="Size versus price">
        <rect x={x(164)} y={T} width={x(180) - x(164)} height={B - T} fill="var(--color-band-soft)" />
        {[0, 0.5, 1].map((w) => (
          <g key={w}>
            <line x1={L} x2={W - 10} y1={y(w)} y2={y(w)} stroke="var(--color-line)" />
            <text x={L - 6} y={y(w) + 3.5} textAnchor="end" fontSize={10} fontFamily="var(--font-mono)" fill="var(--color-fg-3)">
              {w * 100}%
            </text>
          </g>
        ))}
        {[150, 164, 170, 180, 200].map((p) => (
          <text key={p} x={x(p)} y={B + 18} textAnchor="middle" fontSize={10} fontFamily="var(--font-mono)" fill={p === 170 ? "var(--color-down)" : p === 164 || p === 180 ? "var(--color-band)" : "var(--color-fg-3)"}>
            ${p}
          </text>
        ))}
        <path d={`M${x(150)},${y(0)} L${x(170)},${y(0)} L${x(170)},${y(1)} L${x(210)},${y(1)}`} fill="none" stroke="var(--color-down)" strokeWidth={1.6} strokeDasharray="5 4" />
        <path d={`M${x(150)},${y(0)} L${x(164)},${y(0)} L${x(180)},${y(1)} L${x(210)},${y(1)}`} fill="none" stroke="var(--color-band)" strokeWidth={2.4} style={{ filter: "drop-shadow(0 0 6px rgba(255,178,36,.5))" }} />
        <text x={x(170) - 6} y={y(0.62)} textAnchor="end" fontSize={10} fontFamily="var(--font-mono)" fill="var(--color-down)">
          cliff
        </text>
        <text x={x(180) + 8} y={y(0.5)} fontSize={10} fontFamily="var(--font-mono)" fill="var(--color-band)" letterSpacing="1">
          ← BAND: SIZE FADES
        </text>
      </svg>
    </div>
  );
}

function Outcome({
  name,
  path,
  band,
  std,
  wl,
  verdict,
}: {
  name: string;
  path: string;
  band: string;
  std: { v: string; note: string };
  wl: { v: string; note: string };
  verdict: "win" | "cost";
}) {
  return (
    <div data-label={verdict === "win" ? "wick survived" : "cost of the band"} className={cx("frame frame-hover flex flex-col p-5", verdict === "win" && "frame-signal")}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[17px] font-bold text-fg">{name}</div>
          <div className="mt-1 font-mono text-[12px] text-fg-2">{path}</div>
        </div>
        <Tag tone={verdict === "win" ? "up" : "neutral"}>{verdict === "win" ? "saved" : "trade-off"}</Tag>
      </div>
      <div className="mt-1 font-mono text-[11px] text-fg-3">{band}</div>
      <div className="mt-5 grid flex-1 grid-cols-2 gap-px border border-line bg-line">
        <div className="bg-surface p-3">
          <div className="kicker !text-[10px]">Standard</div>
          <div className={cx("mt-1 font-mono text-[22px] font-bold tracking-tight", std.v === "$0" ? "text-down" : "text-fg")}>{std.v}</div>
          <div className="mt-1 font-mono text-[10.5px] text-fg-3">{std.note}</div>
        </div>
        <div className="bg-surface p-3">
          <div className="kicker !text-[10px] !text-band">Wickless</div>
          <div className="mt-1 font-mono text-[22px] font-bold tracking-tight text-band">{wl.v}</div>
          <div className="mt-1 font-mono text-[10.5px] text-fg-3">{wl.note}</div>
        </div>
      </div>
    </div>
  );
}

function Guard({ code, title, text }: { code: string; title: string; text: string }) {
  return (
    <div className="group bg-surface p-5 transition-colors hover:bg-[#080b12]">
      <div className="font-mono text-[11px] text-band/80">{code}</div>
      <div className="mt-3 text-[15.5px] font-bold text-fg">{title}</div>
      <p className="mt-2 text-[13.5px] leading-relaxed text-fg-2">{text}</p>
      <div className="mt-4 h-px w-8 bg-band-dim transition-all duration-300 group-hover:w-16 group-hover:bg-band" />
    </div>
  );
}

function Fact({ k, v, text }: { k: string; v: string; text: string }) {
  return (
    <div data-label={k.toLowerCase()} className="frame frame-hover p-5">
      <div className="text-[16px] font-bold text-fg">{v}</div>
      <p className="mt-1.5 text-[13.5px] leading-relaxed text-fg-2">{text}</p>
    </div>
  );
}

/** Where the money moves between traders, keepers and the LP pool. */
function FeeFlow() {
  const node = (x: number, y: number, w: number, label: string, sub: string, accent = false) => (
    <g>
      <rect x={x} y={y} width={w} height={56} fill={accent ? "var(--color-band-soft)" : "var(--color-raised)"} stroke={accent ? "var(--color-band)" : "var(--color-line-strong)"} />
      <text x={x + w / 2} y={y + 24} textAnchor="middle" fontSize={13} fontWeight={700} fill="var(--color-fg)">
        {label}
      </text>
      <text x={x + w / 2} y={y + 42} textAnchor="middle" fontSize={10} fontFamily="var(--font-mono)" fill="var(--color-fg-3)">
        {sub}
      </text>
    </g>
  );
  const arrow = (d: string, label: string, lx: number, ly: number, tone = "var(--color-band)") => (
    <g>
      <path d={d} fill="none" stroke={tone} strokeWidth={1.4} markerEnd="url(#arr)" strokeDasharray="4 3">
        <animate attributeName="stroke-dashoffset" from="14" to="0" dur="1.2s" repeatCount="indefinite" />
      </path>
      <text x={lx} y={ly} textAnchor="middle" fontSize={10} fontFamily="var(--font-mono)" fill={tone}>
        {label}
      </text>
    </g>
  );
  return (
    <div>
      <div className="kicker">Value flow per market</div>
      <svg viewBox="0 0 560 300" className="mt-4 block h-auto w-full" role="img" aria-label="Fee flow between traders, keepers and the LP pool">
        <defs>
          <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--color-fg-2)" />
          </marker>
        </defs>
        {node(20, 30, 150, "Traders", "band positions")}
        {node(390, 30, 150, "LP pool", "USDC vault · shares", true)}
        {node(205, 210, 150, "Keepers", "anyone · rebalance_band")}
        {arrow("M170,50 L388,50", "taker fees · losing collateral", 280, 40)}
        {arrow("M388,74 L172,74", "winning PnL (capped)", 280, 92, "var(--color-up)")}
        {arrow("M260,208 L120,90", "", 0, 0, "var(--color-fg-2)")}
        <text x={186} y={162} textAnchor="end" fontSize={10} fontFamily="var(--font-mono)" fill="var(--color-fg-2)">resize to w(P)</text>
        {arrow("M300,208 L450,90", "", 0, 0)}
        <text x={378} y={162} fontSize={10} fontFamily="var(--font-mono)" fill="var(--color-band)">rebalance fee → LPs</text>
      </svg>
    </div>
  );
}

function Metric({ v, k, text }: { v: string; k: string; text: string }) {
  return (
    <div data-label={k.split(" ")[0]} className="frame frame-hover p-5">
      <div className="glow-band font-mono text-[34px] font-bold leading-none tracking-tight text-band">{v}</div>
      <div className="mt-2 font-mono text-[11px] uppercase tracking-[0.12em] text-fg-3">{k}</div>
      <p className="mt-3 text-[13.5px] leading-relaxed text-fg-2">{text}</p>
    </div>
  );
}

const FAQS: [string, string][] = [
  ["Is this a prediction market?", "No. Wickless is a perpetual futures protocol: leveraged long or short exposure to SOL and BTC (JUP is specified but not live on devnet), collateralized in USDC and priced by Pyth."],
  ["Can a Wickless position still lose everything?", "Yes, in two ways: a band that is very deep for its leverage (the program caps the continuous worst case at 92% of collateral), or a gap where price jumps past the band between rebalances. Equity never goes below zero, and you never owe more than you deposited."],
  ["Who runs the keepers?", "Anyone. rebalance_band is permissionless and the repository ships a keeper bot that syncs the latest Pyth price, rebalances in batches of six and settles empty positions. A production deployment should run at least two on separate machines and RPCs."],
  ["Why not just use a stop-loss?", "A stop-loss exits all at once at the first touch, so a wick still takes you out. A band exits gradually and re-enters on the way back, without any order sitting on a book."],
  ["What do the rebalance fees cost?", "0.15% of the size changed on SOL (0.10% on BTC on devnet), paid to LPs. In the flash-wick simulation at the top of this page, the trip deep into the band and back costs about $4 in rebalance fees on $1,000 of notional."],
  ["Is it live on mainnet?", "No. It is live on Solana devnet: SOL-PERP and BTC-PERP on live Pyth prices, with test USDC from a faucet. We plan to take it to mainnet as a capped beta with small limits. The program has not been audited, so the app warns you before you switch to mainnet, and devnet stays the default."],
];

function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="border-t border-line-strong" data-reveal-group>
      {FAQS.map(([q, a], i) => (
        <div key={q} data-open={open === i} className="border-b border-line-strong">
          <button
            type="button"
            onClick={() => setOpen(open === i ? null : i)}
            aria-expanded={open === i}
            className="group flex w-full items-center gap-5 py-5 text-left"
          >
            <span className="font-mono text-[12px] text-band">{String(i + 1).padStart(2, "0")}</span>
            <span className="flex-1 text-[16px] font-semibold text-fg transition-colors group-hover:text-band sm:text-[18px]">{q}</span>
            <span className={cx("font-mono text-[18px] text-fg-3 transition-transform duration-300", open === i && "rotate-45 text-band")}>+</span>
          </button>
          <div className="faq-body">
            <div>
              <p className="max-w-[76ch] pb-6 pl-[44px] text-[15px] leading-relaxed text-fg-2">{a}</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="wrap grid gap-8 py-10 sm:grid-cols-[1fr_auto]">
        <div>
          <Wordmark sub="soft-liquidation perps" />
          <p className="mt-4 max-w-[52ch] text-[13px] leading-relaxed text-fg-3">
            Unaudited software for demonstration. Not an offer of any financial product. Leverage can lose your whole collateral.
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-x-8 gap-y-3 font-mono text-[12px]">
          <Link href="/app" className="text-fg-2 hover:text-band">App</Link>
          <Link href="/docs" className="text-fg-2 hover:text-band">Docs</Link>
          <Link href="/app?tab=liquidity" className="text-fg-2 hover:text-band">Liquidity</Link>
          <Link href="/app?tab=replay" className="text-fg-2 hover:text-band">Wick replay</Link>
          <Link href="/atlas" className="text-fg-2 hover:text-band">Wick Atlas</Link>
          <Link href="/blink" className="text-fg-2 hover:text-band">Blink</Link>
          <a href={REPO} target="_blank" rel="noreferrer" className="text-fg-2 hover:text-band">GitHub</a>
          <span className="text-fg-3">MIT</span>
        </div>
      </div>
    </footer>
  );
}
