"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { formatPrice, formatSignedUsd, formatUsd, shortAddress } from "../lib/band-math";
import { errorMessage, postJson } from "../lib/client";
import { explorerUrl } from "../lib/explorer";
import type { WickReplayResult } from "../lib/types";
import type { ViewProps } from "./app-types";
import { niceTicks } from "./ExposureChart";
import { Button, Empty, Notice, Panel, Spinner, Stat, Td, Th, cx, toneOf } from "./ui";

const PRESETS = [
  {
    id: "flash_wick",
    title: "Flash wick",
    detail: "5x long at $200, band $164–180. Price wicks 17% to $166, then recovers to $196.",
  },
  {
    id: "black_swan",
    title: "Crash through the band",
    detail: "5x long at $200, band $164–180. Price falls 26% to $148 and stays there.",
  },
  {
    id: "short_squeeze",
    title: "Short squeeze",
    detail: "5x short at $200, band $216–232. Price squeezes 14% to $228, then fades to $190.",
  },
] as const;

type PresetId = (typeof PRESETS)[number]["id"];

export function ReplayView({ overview, notify, refresh }: ViewProps) {
  const [preset, setPreset] = useState<PresetId>("flash_wick");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<WickReplayResult | null>(null);

  if (!overview.features.replay) {
    return (
      <Notice>
        The wick replay needs a demo deployment with a test oracle (localnet or a devnet manual-oracle build). This
        deployment follows live Pyth prices.
      </Notice>
    );
  }

  const run = async () => {
    setRunning(true);
    try {
      const res = await postJson<WickReplayResult>("/api/replay", { presetId: preset });
      setResult(res);
      notify({ tone: "ok", title: "Replay finished", detail: `${res.ticks.length} steps landed on-chain` });
      void refresh();
    } catch (err) {
      notify({ tone: "error", title: "Replay failed", detail: errorMessage(err, "Request failed") });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[300px_minmax(0,1fr)]">
      <Panel title="Scenario" className="self-start">
        <div className="space-y-2" role="radiogroup" aria-label="Scenario">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={preset === p.id}
              onClick={() => setPreset(p.id)}
              className={cx(
                "block w-full rounded-sm border px-3 py-2.5 text-left transition-colors",
                preset === p.id ? "border-fg-3 bg-raised" : "border-line hover:border-line-strong"
              )}
            >
              <div className="text-[13px] font-medium text-fg">{p.title}</div>
              <div className="mt-0.5 text-[12px] leading-relaxed text-fg-3">{p.detail}</div>
            </button>
          ))}
        </div>
        <Button variant="primary" size="lg" className="mt-4 w-full" onClick={run} disabled={running}>
          {running && <Spinner />}
          {running ? "Running on-chain" : "Run replay"}
        </Button>
        <p className="mt-3 text-[12px] leading-relaxed text-fg-3">
          Runs on an isolated market. Every step is a real transaction: an oracle update, then a keeper rebalance. The
          standard perp is computed alongside with 5% maintenance margin.
        </p>
      </Panel>

      <div className="min-w-0 space-y-3">
        {!result ? (
          <Panel>
            {running ? (
              <div className="flex h-64 items-center justify-center gap-2 text-[13px] text-fg-3">
                <Spinner /> Landing oracle updates and rebalances
              </div>
            ) : (
              <Empty>Pick a scenario and run it to compare a Wickless position with a standard perp.</Empty>
            )}
          </Panel>
        ) : (
          <ReplayResult result={result} overview={overview} />
        )}
      </div>
    </div>
  );
}

function ReplayResult({ result, overview }: { result: WickReplayResult; overview: ViewProps["overview"] }) {
  const pnl = result.finalWicklessPayout - result.collateralUsdc;
  const minWeight = Math.min(...result.ticks.map((t) => t.wicklessWeightPct));
  const fees = result.ticks.reduce((s, t) => s + t.rebalanceFee, 0);
  const hardLiquidated = result.ticks.some((t) => t.hardPerpLiquidated);

  return (
    <>
      <Panel title={result.title}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat
            label="Wickless payout"
            value={formatUsd(result.finalWicklessPayout)}
            sub={<span className={toneOf(pnl) === "down" ? "text-down" : toneOf(pnl) === "up" ? "text-up" : ""}>{formatSignedUsd(pnl)} on {formatUsd(result.collateralUsdc)}</span>}
          />
          <Stat
            label="Standard perp"
            value={hardLiquidated ? "Liquidated" : formatUsd(result.finalHardPerpEquity)}
            tone={hardLiquidated ? "down" : undefined}
            sub={`Liquidation price ${formatPrice(result.hardLiqPrice)}`}
          />
          <Stat label="Lowest exposure" value={`${minWeight.toFixed(0)}%`} sub={`Band ${formatPrice(result.bandLow)}–${formatPrice(result.bandHigh)}`} />
          <Stat label="Fees paid" value={formatUsd(fees)} sub="Taker and rebalance" />
        </div>
        <div className="mt-5 border-t border-line pt-4">
          <ReplayChart result={result} />
        </div>
      </Panel>

      <Panel title="Steps" bodyClassName="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <Th>Step</Th>
              <Th align="right">Price</Th>
              <Th align="right">Exposure</Th>
              <Th align="right">Wickless equity</Th>
              <Th align="right">Standard perp</Th>
              <Th align="right">Fee</Th>
              <Th align="right">Transaction</Th>
            </tr>
          </thead>
          <tbody>
            {result.ticks.map((t) => (
              <tr key={t.step}>
                <Td>
                  <span className="text-fg-3">{t.step}</span> <span className="ml-1">{t.label}</span>
                </Td>
                <Td align="right">{formatPrice(t.price)}</Td>
                <Td align="right" className={t.wicklessWeightPct < 99.5 ? "text-band" : ""}>
                  {t.wicklessWeightPct.toFixed(0)}%
                </Td>
                <Td align="right">{formatUsd(t.wicklessEquity)}</Td>
                <Td align="right" className={t.hardPerpLiquidated ? "text-down" : ""}>
                  {t.hardPerpLiquidated ? "Liquidated" : formatUsd(t.hardPerpEquity)}
                </Td>
                <Td align="right" className="text-fg-2">
                  {formatUsd(t.rebalanceFee)}
                </Td>
                <Td align="right">
                  {t.txSig ? (
                    <a
                      className="font-mono text-[12px] text-fg-3 hover:text-fg"
                      href={explorerUrl("tx", t.txSig, overview.cluster, overview.rpcUrl)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {shortAddress(t.txSig)}
                    </a>
                  ) : (
                    "—"
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </>
  );
}

/** Price path with the band (top) and equity of both positions (bottom), sharing the step axis. */
function ReplayChart({ result }: { result: WickReplayResult }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(320, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const ticks = result.ticks;
  const pad = { l: 48, r: 16 };
  const w = width - pad.l - pad.r;
  const priceH = 150;
  const eqH = 130;
  const gap = 34;
  const top = 10;
  const eqTop = top + priceH + gap;
  const height = eqTop + eqH + 28;
  const x = (i: number) => pad.l + (ticks.length > 1 ? (i / (ticks.length - 1)) * w : w / 2);

  const prices = [...ticks.map((t) => t.price), result.bandLow, result.bandHigh, result.hardLiqPrice];
  const pMin = Math.min(...prices);
  const pMax = Math.max(...prices);
  const pPad = (pMax - pMin) * 0.08;
  const p0 = pMin - pPad;
  const p1 = pMax + pPad;
  const yP = (p: number) => top + (1 - (p - p0) / (p1 - p0)) * priceH;

  const eMax = Math.max(result.collateralUsdc, ...ticks.map((t) => Math.max(t.wicklessEquity, t.hardPerpEquity))) * 1.05;
  const yE = (v: number) => eqTop + (1 - v / eMax) * eqH;

  const line = (pts: [number, number][]) => pts.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)},${b.toFixed(1)}`).join(" ");
  const pricePath = line(ticks.map((t, i) => [x(i), yP(t.price)]));
  const wickPath = line(ticks.map((t, i) => [x(i), yE(t.wicklessEquity)]));
  const hardPath = line(ticks.map((t, i) => [x(i), yE(t.hardPerpEquity)]));

  return (
    <div ref={ref} className="w-full select-none">
      <svg width={width} height={height} role="img" aria-label="Replay price path and equity" className="block">
        {/* price grid */}
        {niceTicks(p0, p1, 4).map((p) => (
          <g key={`p${p}`}>
            <line x1={pad.l} x2={pad.l + w} y1={yP(p)} y2={yP(p)} stroke="var(--color-line)" />
            <text x={pad.l - 8} y={yP(p) + 4} textAnchor="end" fontSize={11} fill="var(--color-fg-3)">
              {formatPrice(p)}
            </text>
          </g>
        ))}
        <rect x={pad.l} width={w} y={yP(result.bandHigh)} height={Math.max(1, yP(result.bandLow) - yP(result.bandHigh))} fill="var(--color-band-soft)" />
        <line x1={pad.l} x2={pad.l + w} y1={yP(result.hardLiqPrice)} y2={yP(result.hardLiqPrice)} stroke="var(--color-down)" strokeOpacity={0.7} strokeDasharray="4 3" />
        <text x={pad.l + w} y={yP(result.hardLiqPrice) - 5} textAnchor="end" fontSize={11} fill="var(--color-down)">
          Standard perp liquidation {formatPrice(result.hardLiqPrice)}
        </text>
        <text x={pad.l + 6} y={yP(result.bandHigh) + 13} fontSize={11} fill="var(--color-band)">
          Band
        </text>
        <path d={pricePath} fill="none" stroke="var(--color-fg)" strokeWidth={1.75} strokeLinejoin="round" />
        {ticks.map((t, i) => (
          <circle key={`pc${i}`} cx={x(i)} cy={yP(t.price)} r={2.5} fill="var(--color-fg)" />
        ))}
        <text x={pad.l} y={top + priceH + 20} fontSize={11} fill="var(--color-fg-3)">
          Price
        </text>

        {/* equity grid */}
        {niceTicks(0, eMax, 3).map((v) => (
          <g key={`e${v}`}>
            <line x1={pad.l} x2={pad.l + w} y1={yE(v)} y2={yE(v)} stroke="var(--color-line)" />
            <text x={pad.l - 8} y={yE(v) + 4} textAnchor="end" fontSize={11} fill="var(--color-fg-3)">
              ${v}
            </text>
          </g>
        ))}
        <path d={hardPath} fill="none" stroke="var(--color-down)" strokeOpacity={0.8} strokeWidth={1.25} strokeDasharray="4 3" />
        <path d={wickPath} fill="none" stroke="var(--color-fg)" strokeWidth={1.75} strokeLinejoin="round" />
        {ticks.map((t, i) => (
          <text key={`l${i}`} x={x(i)} y={height - 8} textAnchor={i === 0 ? "start" : i === ticks.length - 1 ? "end" : "middle"} fontSize={11} fill="var(--color-fg-3)">
            {width > 560 || i % 2 === 0 ? t.label : ""}
          </text>
        ))}
      </svg>
      <div className="flex flex-wrap gap-x-5 gap-y-1 px-1 pt-1 text-[12px] text-fg-3">
        <span className="inline-flex items-center gap-1.5">
          <svg width="16" height="8" aria-hidden>
            <line x1="0" x2="16" y1="4" y2="4" stroke="var(--color-fg)" strokeWidth="1.75" />
          </svg>
          Wickless equity
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg width="16" height="8" aria-hidden>
            <line x1="0" x2="16" y1="4" y2="4" stroke="var(--color-down)" strokeWidth="1.25" strokeDasharray="4 3" />
          </svg>
          Standard perp equity
        </span>
      </div>
    </div>
  );
}
