"use client";

import React, { useState } from "react";
import { validateBandPreview } from "../../lib/band-math";
import { ExposureChart } from "../ExposureChart";
import { Meter, Segmented, cx } from "../ui";

const ENTRY = 200;
const COLLATERAL = 1_000;
const REBALANCE_FEE_BPS = 15;
const TAKER_FEE_BPS = 10;

const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: v % 1 ? 2 : 0 })}`;

/**
 * Interactive band designer. Uses the same preview math the app uses before it sends a
 * transaction (a mirror of the program's solvency check), so "accepted" here means the
 * program's check would pass for these inputs.
 */
export function BandDesigner() {
  const [side, setSide] = useState<"long" | "short">("long");
  const [leverage, setLeverage] = useState(5);
  // Band edges as distance from entry, in percent.
  const [near, setNear] = useState(10);
  const [far, setFar] = useState(18);

  const isLong = side === "long";
  const nearPrice = isLong ? ENTRY * (1 - near / 100) : ENTRY * (1 + near / 100);
  const farPrice = isLong ? ENTRY * (1 - far / 100) : ENTRY * (1 + far / 100);
  const bandLow = Math.min(nearPrice, farPrice);
  const bandHigh = Math.max(nearPrice, farPrice);
  const maxQty = (COLLATERAL * leverage) / ENTRY;
  const preview = validateBandPreview({
    collateralUsdc: COLLATERAL,
    maxBaseQty: maxQty,
    entryPrice: ENTRY,
    bandLow,
    bandHigh,
    isLong,
    rebalanceFeeBps: REBALANCE_FEE_BPS,
    takerFeeBps: TAKER_FEE_BPS,
  });
  const lossPct = (preview.worstCaseLoss / COLLATERAL) * 100;

  return (
    <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
      <div data-label="inputs" className="frame min-w-0 space-y-6 p-5">
        <Segmented
          className="w-full"
          value={side}
          onChange={setSide}
          options={[
            { value: "long", label: "Long", tone: "up" },
            { value: "short", label: "Short", tone: "down" },
          ]}
        />
        <Slider label="Leverage" value={leverage} display={`${leverage.toFixed(1)}x`} min={1} max={20} step={0.5} onChange={setLeverage} />
        <Slider
          label={isLong ? "Band starts below entry" : "Band starts above entry"}
          value={near}
          display={`${near.toFixed(1)}%`}
          min={0.5}
          max={40}
          step={0.5}
          onChange={(v) => {
            setNear(v);
            if (far < v + 0.5) setFar(Math.min(60, v + 0.5));
          }}
        />
        <Slider
          label="Band ends at"
          value={far}
          display={`${far.toFixed(1)}%`}
          min={1}
          max={60}
          step={0.5}
          onChange={(v) => {
            setFar(v);
            if (near > v - 0.5) setNear(Math.max(0.5, v - 0.5));
          }}
        />
        <div className="border-t border-line pt-4 font-mono text-[11px] leading-relaxed text-fg-3">
          {usd(COLLATERAL)} collateral · entry {usd(ENTRY)} · taker {TAKER_FEE_BPS / 100}% · rebalance {REBALANCE_FEE_BPS / 100}%
        </div>
      </div>

      <div data-label="program.check" className={cx("frame min-w-0 p-5", preview.valid ? "frame-signal" : "!border-down/50")}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="kicker">Verdict</div>
            <div className={cx("mt-1 font-mono text-[20px] font-bold tracking-tight", preview.valid ? "text-up" : "text-down")}>
              {preview.valid ? "ACCEPTED" : "REJECTED"}
            </div>
            <div className="mt-1 max-w-[46ch] text-[13px] text-fg-2">{preview.reason}</div>
          </div>
          <div className="grid w-full grid-cols-3 gap-4 sm:w-auto sm:gap-5 sm:text-right">
            <Figure k="Notional" v={usd(preview.notional)} />
            <Figure k="Worst case" v={`${lossPct.toFixed(0)}%`} tone={preview.valid ? undefined : "down"} />
            <Figure k="Std. liquidation" v={usd(Number(preview.hardLiqPrice.toFixed(2)))} tone="down" />
          </div>
        </div>
        <div className="mt-4">
          <div className="flex justify-between font-mono text-[11px] text-fg-3">
            <span>Allowed loss used</span>
            <span className={preview.riskUsedPct > 100 ? "text-down" : "text-band"}>{Math.min(999, preview.riskUsedPct).toFixed(0)}% of 92%</span>
          </div>
          <div className="mt-1.5">
            <Meter pct={preview.riskUsedPct} tone={preview.riskUsedPct > 100 ? "down" : "band"} />
          </div>
        </div>
        <div className="mt-5 overflow-x-auto border-t border-line pt-4">
          <ExposureChart
            isLong={isLong}
            bandLow={bandLow}
            bandHigh={bandHigh}
            entryPrice={ENTRY}
            markPrice={ENTRY}
            hardLiqPrice={preview.hardLiqPrice}
            height={210}
          />
        </div>
      </div>
    </div>
  );
}

export function Slider({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  const id = label.toLowerCase().replace(/[^a-z]+/g, "-");
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-[12.5px] font-medium text-fg-2">
          {label}
        </label>
        <span className="font-mono text-[13px] font-semibold text-band">{display}</span>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-2 w-full" />
    </div>
  );
}

function Figure({ k, v, tone }: { k: string; v: string; tone?: "down" }) {
  return (
    <div>
      <div className="kicker !text-[10px]">{k}</div>
      <div className={cx("mt-1 font-mono text-[15px] font-semibold", tone === "down" ? "text-down" : "text-fg")}>{v}</div>
    </div>
  );
}
