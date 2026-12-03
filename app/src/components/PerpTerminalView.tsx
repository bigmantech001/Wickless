"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  History,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import { computeSmartBand, formatUsd, priceDigits, validateBandPreview } from "../lib/band-math";
import { errorMessage, postJson } from "../lib/client";
import type { BandPositionView, PerpMarketView } from "../lib/types";
import { BandRampChart } from "./BandRampChart";
import type { SendAction } from "./useWicklessActions";

interface PerpTerminalViewProps {
  markets: PerpMarketView[];
  positions: BandPositionView[];
  walletUsdc: number;
  online: boolean;
  initialSymbol?: string | null;
  send: SendAction;
  onRefresh: () => Promise<void>;
}

/** Reference prices the shock buttons are anchored to, so repeated shocks don't compound. */
const SHOCK_BASE_PRICES: Record<string, number> = {
  "SOL-PERP": 200,
  "BTC-PERP": 98_000,
  "JUP-PERP": 1.2,
};

const SHOCKS = [
  { label: "Wick -17%", mult: 0.83, tone: "border-rose-500/40 bg-rose-500/10 text-rose-300" },
  { label: "Dip -12%", mult: 0.88, tone: "border-amber-500/40 bg-amber-500/10 text-amber-300" },
  { label: "Base 0%", mult: 1.0, tone: "border-slate-700 bg-slate-900 text-slate-200" },
  { label: "Squeeze +12%", mult: 1.12, tone: "border-sky-500/40 bg-sky-500/10 text-sky-300" },
  { label: "Rally +18%", mult: 1.18, tone: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
];

const fmtPrice = (p: number) => p.toFixed(p < 10 ? 2 : 0);
const shortSig = (sig: string) => `${sig.slice(0, 10)}…${sig.slice(-6)}`;

function signedUsd(v: number) {
  return `${v >= 0 ? "+" : "−"}${formatUsd(Math.abs(v))}`;
}

export function PerpTerminalView({
  markets,
  positions,
  walletUsdc,
  online,
  initialSymbol,
  send,
  onRefresh,
}: PerpTerminalViewProps) {
  const startMarket =
    markets.find((m) => m.symbol === initialSymbol) ??
    markets.find((m) => m.symbol === "SOL-PERP") ??
    markets[0] ??
    null;

  const [symbol, setSymbol] = useState(startMarket?.symbol ?? "SOL-PERP");
  const [isLong, setIsLong] = useState(true);
  const [collateralUsdc, setCollateralUsdc] = useState(250);
  const [leverage, setLeverage] = useState(5);
  const [band, setBand] = useState(() =>
    startMarket ? computeSmartBand(startMarket.markPrice, true, 5) : { bandLow: 164, bandHigh: 180 }
  );

  const [opening, setOpening] = useState(false);
  const [shocking, setShocking] = useState(false);
  const [closingId, setClosingId] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const activeMarket = markets.find((m) => m.symbol === symbol) ?? markets[0] ?? null;
  const maxLeverage = Math.min(12, activeMarket?.maxLeverage ?? 12);

  const refit = (market: PerpMarketView | null, long: boolean, lev: number) => {
    if (market) setBand(computeSmartBand(market.markPrice, long, lev));
  };

  const selectMarket = (next: PerpMarketView) => {
    const lev = Math.min(leverage, Math.min(12, next.maxLeverage));
    setSymbol(next.symbol);
    setLeverage(lev);
    refit(next, isLong, lev);
  };

  const selectSide = (long: boolean) => {
    setIsLong(long);
    refit(activeMarket, long, leverage);
  };

  const changeLeverage = (lev: number) => {
    setLeverage(lev);
    refit(activeMarket, isLong, lev);
  };

  const maxBaseQty = activeMarket ? (collateralUsdc * leverage) / activeMarket.markPrice : 0;

  const preview = useMemo(
    () =>
      validateBandPreview({
        collateralUsdc,
        maxBaseQty,
        entryPrice: activeMarket?.markPrice ?? 0,
        bandLow: band.bandLow,
        bandHigh: band.bandHigh,
        isLong,
        rebalanceFeeBps: activeMarket?.rebalanceFeeBps ?? 15,
      }),
    [collateralUsdc, maxBaseQty, activeMarket?.markPrice, band, isLong, activeMarket?.rebalanceFeeBps]
  );

  const insufficient = collateralUsdc > walletUsdc;
  const canOpen = online && preview.valid && collateralUsdc >= 1 && !insufficient && !opening;

  const handleOpen = async () => {
    if (!activeMarket) return;
    setOpening(true);
    setStatusMsg(null);
    try {
      const data = await send<{ positionId: number }>("/api/open", {
        symbol: activeMarket.symbol,
        collateralUsdc,
        leverage,
        isLong,
        bandLow: band.bandLow,
        bandHigh: band.bandHigh,
      });
      setStatusMsg({
        type: "ok",
        text: `Opened position #${data.positionId} (${data.computeUnits.toLocaleString()} CU) • ${shortSig(data.signature)}`,
      });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ type: "err", text: errorMessage(err, "Failed to open position") });
    } finally {
      setOpening(false);
    }
  };

  const handleShock = async (targetPrice: number) => {
    if (!activeMarket) return;
    setShocking(true);
    setStatusMsg(null);
    try {
      const data = await postJson<{ rebalancedCount: number; failedCount: number }>("/api/shock", {
        symbol: activeMarket.symbol,
        newPrice: targetPrice,
      });
      setStatusMsg({
        type: "ok",
        text: `Oracle → $${targetPrice.toFixed(priceDigits(targetPrice))} • keeper rebalanced ${data.rebalancedCount} position(s)${
          data.failedCount ? `, ${data.failedCount} failed` : ""
        }.`,
      });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ type: "err", text: errorMessage(err, "Oracle shock failed") });
    } finally {
      setShocking(false);
    }
  };

  const handleClose = async (pos: BandPositionView) => {
    setClosingId(pos.positionId);
    setStatusMsg(null);
    try {
      const data = await send("/api/close", { symbol: pos.symbol, positionId: pos.positionId });
      setStatusMsg({ type: "ok", text: `Closed position #${pos.positionId} • ${shortSig(data.signature)}` });
      await onRefresh();
    } catch (err) {
      setStatusMsg({ type: "err", text: errorMessage(err, "Failed to close position") });
    } finally {
      setClosingId(null);
    }
  };

  if (!activeMarket) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#0d1117] p-8 text-center font-mono text-sm text-slate-400">
        No perp markets loaded yet.
      </div>
    );
  }

  const basePrice = SHOCK_BASE_PRICES[activeMarket.symbol] ?? activeMarket.markPrice;
  const openPositions = positions.filter((p) => p.isOpen);
  const closedPositions = positions.filter((p) => !p.isOpen);
  const priceStep = activeMarket.markPrice < 10 ? "0.01" : "1";

  return (
    <div className="space-y-5">
      {/* Market bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0d1117] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {markets.map((m) => (
            <button
              key={m.symbol}
              type="button"
              onClick={() => selectMarket(m)}
              className={`rounded-lg border px-3.5 py-2 font-mono text-xs font-bold transition-all ${
                m.symbol === activeMarket.symbol
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-800 bg-slate-950 text-slate-400 hover:text-white"
              }`}
            >
              {m.symbol}{" "}
              <span className="ml-1 text-slate-300">
                ${m.markPrice.toLocaleString(undefined, { maximumFractionDigits: priceDigits(m.markPrice) })}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-slate-400">
          <span>
            LP Vault: <strong className="text-white">{formatUsd(activeMarket.totalLpCollateral, 0)}</strong>
          </span>
          <span>
            Open Interest: <strong className="text-slate-200">{formatUsd(activeMarket.openNotional, 0)}</strong>
          </span>
          <span>
            Spread: <strong className="text-slate-200">{activeMarket.rebalanceFeeBps} bps</strong>
          </span>
          <span>
            Wick Saves: <strong className="text-emerald-300">{activeMarket.wickSavesCount}</strong>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: chart, oracle shock, positions */}
        <div className="space-y-5 xl:col-span-7">
          <BandRampChart
            markPrice={activeMarket.markPrice}
            bandLow={band.bandLow}
            bandHigh={band.bandHigh}
            hardLiqPrice={preview.hardLiqPrice}
            isLong={isLong}
          />

          <div className="space-y-3 rounded-xl border border-slate-800/90 bg-[#0d1117] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-amber-300">
                <Zap className="h-4 w-4" />
                <span>Oracle Shock & Keeper Crank ({activeMarket.symbol})</span>
              </div>
              <span className="font-mono text-xs text-slate-400">
                Current Mark:{" "}
                <strong className="text-white">
                  ${activeMarket.markPrice.toFixed(priceDigits(activeMarket.markPrice))}
                </strong>
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Moves the on-chain mark price for every trader on this market, then the permissionless{" "}
              <code className="font-mono text-slate-200">rebalance_band</code> keeper scales all open positions
              along their soft-liquidation bands.
            </p>
            <div className="grid grid-cols-2 gap-2 font-mono text-xs sm:grid-cols-5">
              {SHOCKS.map((btn) => {
                const target = Number((basePrice * btn.mult).toFixed(priceDigits(basePrice)));
                return (
                  <button
                    key={btn.label}
                    type="button"
                    disabled={shocking || !online}
                    onClick={() => handleShock(target)}
                    className={`rounded-lg border px-2 py-2 font-semibold transition-opacity disabled:opacity-50 ${btn.tone}`}
                  >
                    <div>{btn.label}</div>
                    <div className="text-[10px] opacity-80">${target}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Open positions */}
          <div className="space-y-3 rounded-xl border border-slate-800/90 bg-[#0d1117] p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-slate-300">
                <Activity className="h-4 w-4 text-emerald-400" />
                <span>Your Band Positions ({openPositions.length} Open)</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500">Live PDA state from Solana</span>
            </div>

            {openPositions.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-800 p-5 text-center text-xs text-slate-500">
                No open positions. Open a wick-protected Long or Short in the ticket on the right.
              </div>
            ) : (
              <div className="space-y-3">
                {openPositions.map((pos) => (
                  <div
                    key={pos.address}
                    className="space-y-2.5 rounded-lg border border-slate-800 bg-slate-950/70 p-3.5 font-mono text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded px-2 py-0.5 font-bold ${
                            pos.isLong ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {pos.isLong ? "LONG" : "SHORT"} {pos.symbol}
                        </span>
                        <span className="text-slate-400">#{pos.positionId}</span>
                        <span className="text-slate-400">
                          Band [${fmtPrice(pos.bandLow)} – ${fmtPrice(pos.bandHigh)}]
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={closingId === pos.positionId || !online}
                        onClick={() => handleClose(pos)}
                        className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-emerald-400 hover:text-emerald-300 disabled:opacity-50"
                      >
                        {closingId === pos.positionId ? "Closing…" : "Close & Settle"}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums sm:grid-cols-4">
                      <div>
                        <div className="text-slate-500">Entry → Mark</div>
                        <div className="font-semibold text-white">
                          ${fmtPrice(pos.entryPrice)} → ${fmtPrice(pos.currentMarkPrice)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Live Equity (PnL)</div>
                        <div
                          className={`font-bold ${
                            pos.unrealizedPnl >= 0 ? "text-emerald-300" : "text-amber-300"
                          }`}
                        >
                          {formatUsd(pos.liveEquity)} ({signedUsd(pos.unrealizedPnl)})
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Active Size (Exposure)</div>
                        <div
                          className="font-semibold text-sky-300"
                          title={`Band weight at mark: ${pos.currentWeightPct.toFixed(0)}%`}
                        >
                          {pos.activeBaseQty.toFixed(2)} / {pos.maxBaseQty.toFixed(2)} (
                          {pos.exposurePct.toFixed(0)}%)
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Deepest Dip / Cranks</div>
                        <div className="text-slate-300">
                          {pos.minWeightPctSeen.toFixed(0)}% • {pos.rebalanceTicks}
                        </div>
                      </div>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-emerald-400 transition-all duration-300"
                        style={{ width: `${Math.min(100, pos.exposurePct).toFixed(1)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* History */}
          {closedPositions.length > 0 && (
            <div className="space-y-3 rounded-xl border border-slate-800/90 bg-[#0d1117] p-5">
              <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-slate-300">
                <History className="h-4 w-4 text-slate-400" />
                <span>Position History ({closedPositions.length} Closed)</span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-slate-800 font-mono text-[11px]">
                <table className="w-full min-w-[560px] tabular-nums">
                  <thead className="bg-slate-900/80 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium">Position</th>
                      <th className="px-3 py-2 text-right font-medium">Entry → Close</th>
                      <th className="px-3 py-2 text-right font-medium">Collateral</th>
                      <th className="px-3 py-2 text-right font-medium">Payout</th>
                      <th className="px-3 py-2 text-right font-medium">Realized PnL</th>
                      <th className="px-3 py-2 text-right font-medium">Fees / Cranks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {closedPositions.map((pos) => (
                      <tr key={pos.address} className="border-t border-slate-800/80">
                        <td className="px-3 py-2 text-left">
                          <span className={pos.isLong ? "text-emerald-300" : "text-rose-300"}>
                            {pos.isLong ? "LONG" : "SHORT"}
                          </span>{" "}
                          <span className="text-slate-300">{pos.symbol}</span>{" "}
                          <span className="text-slate-500">#{pos.positionId}</span>
                        </td>
                        <td className="px-3 py-2 text-right text-slate-300">
                          ${fmtPrice(pos.entryPrice)} → ${fmtPrice(pos.lastMarkPrice)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-300">
                          {formatUsd(pos.collateralDeposited)}
                        </td>
                        <td className="px-3 py-2 text-right text-white">
                          {pos.settledPayout === null ? "—" : formatUsd(pos.settledPayout)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-semibold ${
                            pos.realizedPnl === null
                              ? "text-slate-500"
                              : pos.realizedPnl >= 0
                                ? "text-emerald-300"
                                : "text-rose-300"
                          }`}
                        >
                          {pos.realizedPnl === null ? "—" : signedUsd(pos.realizedPnl)}
                        </td>
                        <td className="px-3 py-2 text-right text-slate-400">
                          {formatUsd(pos.rebalanceFeesPaid)} / {pos.rebalanceTicks}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Right: order ticket */}
        <div className="xl:col-span-5">
          <div className="space-y-4 rounded-xl border border-slate-800/90 bg-[#0d1117] p-5">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => selectSide(true)}
                className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold ${
                  isLong
                    ? "border border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" />
                <span>Long {activeMarket.symbol}</span>
              </button>
              <button
                type="button"
                onClick={() => selectSide(false)}
                className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold ${
                  !isLong
                    ? "border border-rose-500/40 bg-rose-500/20 text-rose-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <TrendingDown className="h-3.5 w-3.5" />
                <span>Short {activeMarket.symbol}</span>
              </button>
            </div>

            <div>
              <div className="mb-1.5 flex justify-between font-mono text-[11px] text-slate-400">
                <label htmlFor="collateral">MARGIN COLLATERAL</label>
                <button
                  type="button"
                  onClick={() => setCollateralUsdc(Math.floor(walletUsdc))}
                  className="hover:text-emerald-300"
                  title="Use full balance"
                >
                  Avail: {formatUsd(walletUsdc)}
                </button>
              </div>
              <div className="relative">
                <input
                  id="collateral"
                  type="number"
                  min={1}
                  value={collateralUsdc}
                  onChange={(e) => setCollateralUsdc(Math.max(0, Number(e.target.value) || 0))}
                  className={`w-full rounded-lg border bg-slate-950 px-3.5 py-2.5 font-mono text-base font-bold text-white outline-none focus:border-emerald-500 ${
                    insufficient ? "border-rose-500/60" : "border-slate-700"
                  }`}
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 font-mono text-xs text-slate-400">
                  USDC
                </span>
              </div>
              {insufficient && (
                <div className="mt-1 font-mono text-[11px] text-rose-300">
                  Exceeds your USDC balance — use the +$5k faucet in the header.
                </div>
              )}
            </div>

            <div>
              <div className="mb-1 flex justify-between font-mono text-[11px] text-slate-400">
                <label htmlFor="leverage">TARGET LEVERAGE</label>
                <span className="font-bold text-white">
                  {leverage}x ({formatUsd(collateralUsdc * leverage, 0)} Notional)
                </span>
              </div>
              <input
                id="leverage"
                type="range"
                min={2}
                max={maxLeverage}
                step={1}
                value={Math.min(leverage, maxLeverage)}
                onChange={(e) => changeLeverage(Number(e.target.value))}
                className="w-full accent-emerald-400"
              />
            </div>

            <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="flex items-center justify-between font-mono text-[11px]">
                <span className="font-semibold uppercase text-emerald-300">
                  Soft-Liquidation Band [P_low, P_high]
                </span>
                <button
                  type="button"
                  onClick={() => refit(activeMarket, isLong, leverage)}
                  className="text-sky-400 hover:underline"
                >
                  Auto-Fit Safe Band
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 font-mono">
                <div>
                  <label htmlFor="band-low" className="mb-1 block text-[10px] text-slate-400">
                    P_low ($)
                  </label>
                  <input
                    id="band-low"
                    type="number"
                    step={priceStep}
                    value={band.bandLow}
                    onChange={(e) => setBand((b) => ({ ...b, bandLow: Number(e.target.value) }))}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label htmlFor="band-high" className="mb-1 block text-[10px] text-slate-400">
                    P_high ($)
                  </label>
                  <input
                    id="band-high"
                    type="number"
                    step={priceStep}
                    value={band.bandHigh}
                    onChange={(e) => setBand((b) => ({ ...b, bandHigh: Number(e.target.value) }))}
                    className="w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-sm text-white outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            <div
              className={`space-y-1.5 rounded-lg border p-3 font-mono text-xs ${
                preview.valid
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-200"
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>On-Chain Band Solvency</span>
                <span>{preview.utilizationPct.toFixed(1)}% / 100%</span>
              </div>
              <div className="text-[11px] opacity-90">{preview.reason}</div>
              <div className="flex justify-between border-t border-white/10 pt-1 text-[11px]">
                <span>Hard Perp Liq Cliff:</span>
                <span className="font-semibold text-rose-300">
                  ${preview.hardLiqPrice.toFixed(priceDigits(preview.hardLiqPrice))}
                </span>
              </div>
            </div>

            {statusMsg && (
              <div
                role="status"
                className={`flex items-center gap-2 rounded-lg border p-2.5 font-mono text-xs ${
                  statusMsg.type === "ok"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                    : "border-rose-500/40 bg-rose-500/10 text-rose-200"
                }`}
              >
                {statusMsg.type === "ok" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                )}
                <span className="break-all">{statusMsg.text}</span>
              </div>
            )}

            <button
              type="button"
              disabled={!canOpen}
              onClick={handleOpen}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>
                {opening
                  ? "Opening on Solana…"
                  : `Open ${leverage}x ${isLong ? "Long" : "Short"} Band Position (${formatUsd(collateralUsdc)})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
