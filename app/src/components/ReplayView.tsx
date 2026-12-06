"use client";

import React, { useMemo, useState } from "react";
import { formatPrice, formatSignedUsd, formatUsd, shortAddress } from "../lib/band-math";
import { errorMessage, postJson } from "../lib/client";
import { explorerUrl } from "../lib/explorer";
import type { WickReplayResult } from "../lib/types";
import type { ViewProps } from "./app-types";
import { TradingChart, type LineSpec, type MarkerSpec, type PriceLineSpec } from "./charts/TradingChart";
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
    title: "Squeeze and fade",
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
      notify({ tone: "ok", title: "Replay finished", detail: `${res.ticks.length} steps landed on chain` });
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
                "block w-full border px-3 py-2.5 text-left transition-colors",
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
          {running ? "Running on chain" : "Run replay"}
        </Button>
        <p className="mt-3 text-[12px] leading-relaxed text-fg-3">
          Runs on an isolated market. Every step is one real transaction: an oracle update and a keeper rebalance together. The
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
          <Stat label="Fees paid" value={formatUsd(fees)} sub="Open fee and rebalances" />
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

/** Price path with the band (top) and equity of both positions (bottom), one point per on-chain step. */
function ReplayChart({ result }: { result: WickReplayResult }) {
  const chart = useMemo(() => {
    const t = result.ticks;
    const labels = t.map((x) => x.label);
    const lines: LineSpec[] = [
      { data: t.map((x, i) => ({ time: i, value: x.price })), color: "#eef0f4", title: "Price", points: true },
      { data: t.map((x, i) => ({ time: i, value: x.wicklessEquity })), color: "#ffb224", title: "Wickless", pane: 1, area: true, precision: 0 },
      { data: t.map((x, i) => ({ time: i, value: x.hardPerpEquity })), color: "#ff5a5f", title: "Standard", pane: 1, lineWidth: 1, dashed: true, precision: 0 },
    ];
    const priceLines: PriceLineSpec[] = [
      { price: result.entryPrice, color: "#8b94a7", title: "Entry", style: "dotted" },
      { price: result.hardLiqPrice, color: "#ff5a5f", title: "Std liq", style: "dashed" },
      { price: result.bandHigh, color: "#ffb224", title: result.isLong ? "Band start" : "Band end", style: "dashed" },
      { price: result.bandLow, color: "#ffb224", title: result.isLong ? "Band end" : "Band start", style: "dashed" },
    ];
    const liq = t.findIndex((x) => x.hardPerpLiquidated);
    const markers: MarkerSpec[] =
      liq >= 0 ? [{ time: liq, position: result.isLong ? "belowBar" : "aboveBar", color: "#ff5a5f", shape: "square", text: "Std liquidated" }] : [];
    return { labels, lines, priceLines, markers, band: { low: result.bandLow, high: result.bandHigh }, panes: [3, 2] };
  }, [result]);

  return (
    <div className="w-full">
      <TradingChart
        height={420}
        lines={chart.lines}
        priceLines={chart.priceLines}
        band={chart.band}
        markers={chart.markers}
        panes={chart.panes}
        stepLabels={chart.labels}
      />
      <div className="flex flex-wrap gap-x-5 gap-y-1 px-1 pt-2 font-mono text-[11px] text-fg-3">
        <span>Top: oracle price per step, band shaded</span>
        <span>
          Bottom: equity · <span className="text-band">Wickless</span> · <span className="text-down">standard perp</span>
        </span>
      </div>
    </div>
  );
}
