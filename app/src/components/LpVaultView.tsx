"use client";

import React, { useState } from "react";
import { AlertCircle, ArrowDownToLine, ArrowUpFromLine, CheckCircle2, Info, Landmark } from "lucide-react";
import { formatUsd } from "../lib/band-math";
import { errorMessage } from "../lib/client";
import type { LpPositionView, PerpMarketView } from "../lib/types";
import type { SendAction } from "./useWicklessActions";

interface LpVaultViewProps {
  markets: PerpMarketView[];
  lpPositions: LpPositionView[];
  walletUsdc: number;
  online: boolean;
  send: SendAction;
  onRefresh: () => Promise<void>;
}

type Side = "deposit" | "withdraw";

const shortSig = (sig: string) => `${sig.slice(0, 10)}…${sig.slice(-6)}`;
const floorCents = (v: number) => Math.floor(v * 100) / 100;

function Stat({ label, value, tone = "text-white" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
      <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className={`mt-1 font-mono text-sm font-bold tabular-nums ${tone}`}>{value}</div>
    </div>
  );
}

export function LpVaultView({ markets, lpPositions, walletUsdc, online, send, onRefresh }: LpVaultViewProps) {
  const [symbol, setSymbol] = useState(
    markets.find((m) => m.symbol === "SOL-PERP")?.symbol ?? markets[0]?.symbol ?? "SOL-PERP"
  );
  const [side, setSide] = useState<Side>("deposit");
  const [depositAmount, setDepositAmount] = useState(1_000);
  const [withdraw, setWithdraw] = useState<{ amount: number; all: boolean }>({ amount: 0, all: false });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const market = markets.find((m) => m.symbol === symbol) ?? markets[0] ?? null;
  if (!market) {
    return (
      <div className="rounded-xl border border-slate-800 bg-[#0d1117] p-8 text-center font-mono text-sm text-slate-400">
        No markets loaded yet.
      </div>
    );
  }

  const position = lpPositions.find((p) => p.market === market.address) ?? null;
  const ownValue = position?.valueUsdc ?? 0;
  const maxWithdraw = Math.max(0, Math.min(ownValue, market.lpWithdrawable));
  const utilization = Math.min(100, market.utilizationPct);

  const selectMarket = (next: string) => {
    setSymbol(next);
    setWithdraw({ amount: 0, all: false });
    setStatus(null);
  };

  const setMaxWithdraw = () => {
    if (ownValue <= market.lpWithdrawable) setWithdraw({ amount: floorCents(ownValue), all: true });
    else setWithdraw({ amount: floorCents(market.lpWithdrawable), all: false });
  };

  const depositInvalid =
    !market.lpPoolInitialized || depositAmount < 1 || depositAmount > walletUsdc;
  const withdrawInvalid =
    !position || position.shares <= 0 || (!withdraw.all && (withdraw.amount <= 0 || withdraw.amount > maxWithdraw + 0.005));

  const submit = async () => {
    setBusy(true);
    setStatus(null);
    try {
      if (side === "deposit") {
        const data = await send<{ sharesMinted: number }>("/api/lp", {
          action: "deposit",
          symbol: market.symbol,
          amountUsdc: depositAmount,
        });
        setStatus({
          type: "ok",
          text: `Deposited ${formatUsd(depositAmount)} for ${data.sharesMinted.toLocaleString(undefined, {
            maximumFractionDigits: 2,
          })} shares • ${shortSig(data.signature)}`,
        });
      } else {
        const data = await send<{ amountUsdc: number; sharesBurned: number }>("/api/lp", {
          action: "withdraw",
          symbol: market.symbol,
          ...(withdraw.all ? { all: true } : { amountUsdc: withdraw.amount }),
        });
        setStatus({
          type: "ok",
          text: `Withdrew ${formatUsd(data.amountUsdc)} (${data.sharesBurned.toLocaleString(undefined, {
            maximumFractionDigits: 2,
          })} shares burned) • ${shortSig(data.signature)}`,
        });
        setWithdraw({ amount: 0, all: false });
      }
      await onRefresh();
    } catch (err) {
      setStatus({ type: "err", text: errorMessage(err, `LP ${side} failed`) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0d1117] p-4">
        <div className="flex flex-wrap items-center gap-2">
          {markets.map((m) => (
            <button
              key={m.symbol}
              type="button"
              onClick={() => selectMarket(m.symbol)}
              className={`rounded-lg border px-3.5 py-2 font-mono text-xs font-bold transition-all ${
                m.symbol === market.symbol
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-800 bg-slate-950 text-slate-400 hover:text-white"
              }`}
            >
              {m.symbol} <span className="ml-1 text-slate-300">{formatUsd(m.totalLpCollateral, 0)}</span>
            </button>
          ))}
        </div>
        <div className="font-mono text-xs text-slate-400">
          Your LP across markets:{" "}
          <strong className="text-white">
            {formatUsd(lpPositions.reduce((a, p) => a + p.valueUsdc, 0))}
          </strong>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-7">
          <div className="space-y-4 rounded-xl border border-slate-800/90 bg-[#0d1117] p-5">
            <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-slate-300">
              <Landmark className="h-4 w-4 text-emerald-400" />
              <span>{market.symbol} LP Vault</span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat label="LP Collateral" value={formatUsd(market.totalLpCollateral)} tone="text-emerald-300" />
              <Stat label="Share Price" value={`$${market.lpSharePrice.toFixed(4)}`} />
              <Stat
                label="Outstanding Shares"
                value={market.totalLpShares.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              />
              <Stat label="Vault USDC" value={formatUsd(market.vaultUsdc)} />
              <Stat label="Open Interest" value={formatUsd(market.openNotional)} />
              <Stat label="Rebalance Spread" value={`${market.rebalanceFeeBps} bps`} />
              <Stat label="Reserve Required" value={formatUsd(market.lpReserveRequired)} tone="text-amber-300" />
              <Stat label="Withdrawable Now" value={formatUsd(market.lpWithdrawable)} tone="text-sky-300" />
              <Stat label="Rebalances / Wick Saves" value={`${market.rebalanceCount} / ${market.wickSavesCount}`} />
            </div>

            <div>
              <div className="mb-1 flex justify-between font-mono text-[11px] text-slate-400">
                <span>Utilization (open interest / LP collateral)</span>
                <span className="text-white">{market.utilizationPct.toFixed(2)}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all ${utilization > 80 ? "bg-rose-400" : utilization > 50 ? "bg-amber-400" : "bg-emerald-400"}`}
                  style={{ width: `${Math.max(utilization, 0.5).toFixed(2)}%` }}
                />
              </div>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-slate-800/90 bg-[#0d1117] p-5 text-xs leading-relaxed text-slate-400">
            <div className="flex items-center gap-2 font-mono uppercase tracking-wider text-slate-300">
              <Info className="h-4 w-4 text-sky-400" />
              <span>How the LP vault works</span>
            </div>
            <p>
              The vault is the counterparty to net trader PnL. Trader losses and the{" "}
              {market.rebalanceFeeBps} bps band-rebalancing spread flow to LPs when positions settle; trader
              profits are paid out of it.
            </p>
            <p>
              Deposits mint shares at the current share price (LP collateral ÷ outstanding shares), so earlier LPs
              are never diluted. The share price moves when positions close — open positions&apos; unrealized PnL
              is not marked into it.
            </p>
            <p>
              Withdrawals must leave at least 20% of open notional in the vault (
              <code className="font-mono text-slate-300">MIN_LP_RESERVE_BPS</code>), enforced on-chain by{" "}
              <code className="font-mono text-slate-300">withdraw_lp</code>, so open positions stay backed.
            </p>
          </div>
        </div>

        <div className="space-y-5 xl:col-span-5">
          <div className="space-y-3 rounded-xl border border-slate-800/90 bg-[#0d1117] p-5">
            <div className="font-mono text-xs uppercase tracking-wider text-slate-300">Your LP Position</div>
            {position ? (
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Value" value={formatUsd(position.valueUsdc)} tone="text-emerald-300" />
                <Stat
                  label="Shares"
                  value={position.shares.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                />
                <Stat label="Deposited" value={formatUsd(position.totalDeposited)} />
                <Stat label="Withdrawn" value={formatUsd(position.totalWithdrawn)} />
                <div className="col-span-2">
                  <Stat
                    label="Lifetime PnL"
                    value={`${position.pnlUsdc >= 0 ? "+" : "−"}${formatUsd(Math.abs(position.pnlUsdc))}`}
                    tone={position.pnlUsdc >= 0 ? "text-emerald-300" : "text-rose-300"}
                  />
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500">
                No LP position in {market.symbol} yet.
              </div>
            )}
          </div>

          <div className="space-y-4 rounded-xl border border-slate-800/90 bg-[#0d1117] p-5">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-slate-950 p-1">
              {(["deposit", "withdraw"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setSide(s);
                    setStatus(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-bold capitalize ${
                    side === s
                      ? "border border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {s === "deposit" ? (
                    <ArrowDownToLine className="h-3.5 w-3.5" />
                  ) : (
                    <ArrowUpFromLine className="h-3.5 w-3.5" />
                  )}
                  {s}
                </button>
              ))}
            </div>

            {side === "deposit" ? (
              <div>
                <div className="mb-1.5 flex justify-between font-mono text-[11px] text-slate-400">
                  <label htmlFor="lp-deposit">DEPOSIT USDC</label>
                  <button
                    type="button"
                    className="hover:text-emerald-300"
                    onClick={() => setDepositAmount(floorCents(walletUsdc))}
                  >
                    Avail: {formatUsd(walletUsdc)}
                  </button>
                </div>
                <input
                  id="lp-deposit"
                  type="number"
                  min={1}
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-base font-bold text-white outline-none focus:border-emerald-500"
                />
                <div className="mt-1.5 font-mono text-[11px] text-slate-500">
                  ≈ {(depositAmount / market.lpSharePrice).toLocaleString(undefined, { maximumFractionDigits: 2 })}{" "}
                  shares at ${market.lpSharePrice.toFixed(4)}
                </div>
                {depositAmount > walletUsdc && (
                  <div className="mt-1 font-mono text-[11px] text-rose-300">
                    Exceeds your USDC balance — use the +$5k faucet in the header.
                  </div>
                )}
              </div>
            ) : (
              <div>
                <div className="mb-1.5 flex justify-between font-mono text-[11px] text-slate-400">
                  <label htmlFor="lp-withdraw">WITHDRAW USDC</label>
                  <button
                    type="button"
                    className="hover:text-emerald-300 disabled:opacity-50"
                    disabled={!position}
                    onClick={setMaxWithdraw}
                  >
                    Max: {formatUsd(maxWithdraw)}
                  </button>
                </div>
                <input
                  id="lp-withdraw"
                  type="number"
                  min={0}
                  value={withdraw.amount}
                  onChange={(e) =>
                    setWithdraw({ amount: Math.max(0, Number(e.target.value) || 0), all: false })
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-base font-bold text-white outline-none focus:border-emerald-500"
                />
                <div className="mt-1.5 font-mono text-[11px] text-slate-500">
                  {withdraw.all
                    ? "Burns all of your shares."
                    : position
                      ? `Limited by your position (${formatUsd(ownValue)}) and the pool reserve (${formatUsd(market.lpWithdrawable)} withdrawable).`
                      : `No ${market.symbol} LP shares to withdraw.`}
                </div>
              </div>
            )}

            {status && (
              <div
                role="status"
                className={`flex items-center gap-2 rounded-lg border p-2.5 font-mono text-xs ${
                  status.type === "ok"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                    : "border-rose-500/40 bg-rose-500/10 text-rose-200"
                }`}
              >
                {status.type === "ok" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                )}
                <span className="break-all">{status.text}</span>
              </div>
            )}

            <button
              type="button"
              disabled={!online || busy || (side === "deposit" ? depositInvalid : withdrawInvalid)}
              onClick={submit}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 py-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {busy
                ? side === "deposit"
                  ? "Depositing…"
                  : "Withdrawing…"
                : side === "deposit"
                  ? `Deposit ${formatUsd(depositAmount)} into ${market.symbol}`
                  : withdraw.all
                    ? `Withdraw everything from ${market.symbol}`
                    : `Withdraw ${formatUsd(withdraw.amount)} from ${market.symbol}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
