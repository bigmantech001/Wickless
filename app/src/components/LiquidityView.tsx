"use client";

import React, { useState } from "react";
import { formatCompactUsd, formatSignedUsd, formatUsd } from "../lib/band-math";
import { errorMessage } from "../lib/client";
import type { PerpMarketView } from "../lib/types";
import type { ViewProps } from "./app-types";
import { Button, Meter, NumberField, Panel, Row, Segmented, Spinner, Stat, Td, Th, cx, toneOf } from "./ui";

export function LiquidityView(props: ViewProps) {
  const { overview, market, selectMarket } = props;
  if (!market) return null;
  const lpBySymbol = new Map(overview.lpPositions.map((p) => [p.symbol, p]));
  const totalValue = overview.lpPositions.reduce((s, p) => s + p.valueUsdc, 0);
  const totalPnl = overview.lpPositions.reduce((s, p) => s + p.pnlUsdc, 0);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-3">
        <Panel title="Pools" bodyClassName="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <Th>Market</Th>
                <Th align="right">Pool value</Th>
                <Th align="right">Share price</Th>
                <Th>Utilization</Th>
                <Th align="right">Withdrawable</Th>
                <Th align="right">Fees earned</Th>
                <Th align="right">Your position</Th>
              </tr>
            </thead>
            <tbody>
              {overview.markets.map((m) => {
                const mine = lpBySymbol.get(m.symbol);
                return (
                  <tr
                    key={m.symbol}
                    onClick={() => selectMarket(m.symbol)}
                    className={cx("cursor-pointer transition-colors hover:bg-raised/60", m.symbol === market.symbol && "bg-raised")}
                  >
                    <Td className="font-medium">{m.symbol}</Td>
                    <Td align="right">{formatCompactUsd(m.lpValue)}</Td>
                    <Td align="right">{m.lpSharePrice.toFixed(4)}</Td>
                    <Td>
                      <div className="flex w-32 items-center gap-2">
                        <Meter pct={m.utilizationPct} tone={m.utilizationPct > 85 ? "down" : "neutral"} />
                        <span className="w-11 shrink-0 text-right text-[12px] text-fg-2">{m.utilizationPct.toFixed(1)}%</span>
                      </div>
                    </Td>
                    <Td align="right">{formatCompactUsd(m.lpWithdrawable)}</Td>
                    <Td align="right">{formatCompactUsd(m.totalFeesCollected)}</Td>
                    <Td align="right">{mine ? formatUsd(mine.valueUsdc) : <span className="text-fg-3">—</span>}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>

        <Panel title={`${market.symbol} pool`}>
          <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
            <Stat label="LP collateral" value={formatUsd(market.totalLpCollateral)} />
            <Stat label="Pool value" value={formatUsd(market.lpValue)} sub="Marks open trader PnL" />
            <Stat label="Reserve required" value={formatUsd(market.lpReserveRequired)} sub={`${market.minLpReservePct.toFixed(0)}% of the larger side's full size`} />
            <Stat label="Open-interest room" value={formatCompactUsd(market.openInterestCapacity)} />
            <Stat label="Long full size" value={formatCompactUsd(market.longMaxNotional)} sub={`${formatCompactUsd(market.longNotional)} active`} />
            <Stat label="Short full size" value={formatCompactUsd(market.shortMaxNotional)} sub={`${formatCompactUsd(market.shortNotional)} active`} />
            <Stat label="Vault balance" value={formatUsd(market.vaultUsdc)} />
            <Stat label="LP cap" value={market.maxLpCollateral === null ? "None" : formatCompactUsd(market.maxLpCollateral)} />
          </div>
          <div className="mt-5 grid gap-4 border-t border-line pt-4 text-[13px] leading-relaxed text-fg-2 md:grid-cols-3">
            <p>
              <span className="text-fg">You are the counterparty.</span> The pool pays traders who win and keeps
              collateral from those who lose, plus every taker and rebalance fee.
            </p>
            <p>
              <span className="text-fg">Share price marks open PnL.</span> Deposits and withdrawals price against the
              pool&apos;s value with open positions marked at the oracle, so nobody enters or exits at a stale value.
            </p>
            <p>
              <span className="text-fg">Withdrawals keep a reserve.</span> Capital backing the larger side&apos;s
              full-size open interest stays in the pool until positions shrink or close.
            </p>
          </div>
        </Panel>
      </div>

      <div className="space-y-3">
        <LpTicket key={market.symbol} {...props} market={market} />
        {overview.lpPositions.length > 0 && (
          <Panel title="Your liquidity">
            <Row label="Total value" value={formatUsd(totalValue)} strong />
            <Row label="Net PnL" value={formatSignedUsd(totalPnl)} tone={toneOf(totalPnl)} />
            {overview.lpPositions.map((p) => (
              <div key={p.symbol} className="mt-3 border-t border-line pt-3">
                <Row label={p.symbol} value={formatUsd(p.valueUsdc)} strong />
                <Row label="Shares" value={p.shares.toLocaleString("en-US", { maximumFractionDigits: 2 })} tone="muted" />
                <Row label="Deposited / withdrawn" value={`${formatUsd(p.totalDeposited)} / ${formatUsd(p.totalWithdrawn)}`} tone="muted" />
                <Row label="PnL" value={formatSignedUsd(p.pnlUsdc)} tone={toneOf(p.pnlUsdc)} />
              </div>
            ))}
          </Panel>
        )}
      </div>
    </div>
  );
}

function LpTicket({
  overview,
  market,
  send,
  connect,
  refresh,
  notify,
  actionBlock,
}: ViewProps & { market: PerpMarketView }) {
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [amount, setAmount] = useState("1000");
  const [busy, setBusy] = useState(false);
  const mine = overview.lpPositions.find((p) => p.symbol === market.symbol) ?? null;
  const value = Number(amount) || 0;
  const myValue = mine?.valueUsdc ?? 0;
  const capRoom = market.maxLpCollateral === null ? Infinity : Math.max(0, market.maxLpCollateral - market.totalLpCollateral);
  const maxWithdraw = Math.min(myValue, market.lpWithdrawable);

  let blocker: string | null = null;
  if (value <= 0) blocker = "Enter an amount";
  else if (mode === "deposit") {
    if (market.paused) blocker = `${market.symbol} is paused for deposits`;
    else if (value > capRoom) blocker = `The pool cap leaves ${formatUsd(capRoom)} of room`;
    else if (overview.walletMode !== "none" && value > overview.walletUsdc) blocker = "Not enough USDC";
  } else {
    if (!mine || mine.shares <= 0) blocker = "You have no liquidity in this pool";
    else if (value > myValue + 0.005) blocker = `Your position is worth ${formatUsd(myValue)}`;
    else if (value > market.lpWithdrawable) blocker = `${formatUsd(market.lpWithdrawable)} can leave the pool right now`;
  }

  const submit = async (all = false) => {
    if (actionBlock?.fix === "connect") return connect();
    setBusy(true);
    try {
      const body = mode === "deposit" || !all ? { action: mode, symbol: market.symbol, amountUsdc: value } : { action: mode, symbol: market.symbol, all: true };
      const res = await send<{ amountUsdc: number }>("/api/lp", body);
      notify({
        tone: "ok",
        title: `${mode === "deposit" ? "Deposited" : "Withdrew"} ${formatUsd(res.amountUsdc)} ${mode === "deposit" ? "to" : "from"} ${market.symbol}`,
        signature: res.signature,
      });
      await refresh();
    } catch (err) {
      notify({ tone: "error", title: `${mode === "deposit" ? "Deposit" : "Withdrawal"} failed`, detail: errorMessage(err, "Transaction failed") });
    } finally {
      setBusy(false);
    }
  };

  const needsConnect = actionBlock?.fix === "connect";
  const blockedByAccount = actionBlock !== null && !needsConnect && !(mode === "withdraw" && actionBlock.reason.includes("paused"));

  return (
    <Panel title="Provide liquidity">
      <div className="space-y-4">
        <Segmented
          className="w-full"
          value={mode}
          onChange={setMode}
          options={[
            { value: "deposit", label: "Deposit" },
            { value: "withdraw", label: "Withdraw" },
          ]}
        />
        <NumberField
          id="lp-amount"
          label="Amount"
          suffix="USDC"
          value={amount}
          onChange={setAmount}
          min={0}
          invalid={!!blocker && value > 0}
          hint={
            overview.walletMode === "none" ? undefined : mode === "deposit" ? (
              <button type="button" className="hover:text-fg-2" onClick={() => setAmount(String(Math.floor(Math.min(overview.walletUsdc, capRoom) * 100) / 100))}>
                Balance {formatUsd(overview.walletUsdc)}
              </button>
            ) : (
              <button type="button" className="hover:text-fg-2" onClick={() => setAmount(String(Math.floor(maxWithdraw * 100) / 100))}>
                Available {formatUsd(maxWithdraw)}
              </button>
            )
          }
        />
        <div className="border-t border-line pt-3">
          {mode === "deposit" ? (
            <>
              <Row label="Shares minted" value={market.lpSharePrice > 0 ? (value / market.lpSharePrice).toLocaleString("en-US", { maximumFractionDigits: 2 }) : "—"} />
              <Row label="Share price" value={market.lpSharePrice.toFixed(4)} />
              <Row label="Pool after" value={formatCompactUsd(market.lpValue + value)} />
            </>
          ) : (
            <>
              <Row label="Your position" value={formatUsd(myValue)} />
              <Row label="Shares burned" value={market.lpSharePrice > 0 ? (value / market.lpSharePrice).toLocaleString("en-US", { maximumFractionDigits: 2 }) : "—"} />
              <Row label="Pool withdrawable" value={formatUsd(market.lpWithdrawable)} />
            </>
          )}
          <Row label="Max slippage" value="0.5%" tone="muted" />
        </div>
        <Button
          size="lg"
          variant="primary"
          className="w-full"
          disabled={busy || (!needsConnect && (blockedByAccount || blocker !== null))}
          onClick={() => submit(false)}
        >
          {busy && <Spinner />}
          {needsConnect ? "Connect wallet" : blockedByAccount ? actionBlock!.reason : mode === "deposit" ? "Deposit" : "Withdraw"}
        </Button>
        {mode === "withdraw" && mine && mine.shares > 0 && !needsConnect && (
          <button
            type="button"
            className="-mt-2 w-full text-center text-[12px] text-fg-3 hover:text-fg-2"
            disabled={busy}
            onClick={() => submit(true)}
          >
            Withdraw everything
          </button>
        )}
        {!needsConnect && !blockedByAccount && blocker && value > 0 && <p className="-mt-2 text-[12px] text-down">{blocker}</p>}
      </div>
    </Panel>
  );
}
