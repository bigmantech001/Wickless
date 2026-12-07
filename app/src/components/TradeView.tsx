"use client";

import React, { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  computeSmartBand,
  formatCompactUsd,
  formatPrice,
  formatQty,
  formatSignedUsd,
  formatUsd,
  priceDigits,
  validateBandPreview,
} from "../lib/band-math";
import { errorMessage, postJson } from "../lib/client";
import { openOutside, shareableUrl, solflareBrowseUrl, useTelegram } from "../lib/telegram";
import type { BandPositionView, PerpMarketView } from "../lib/types";
import type { ViewProps } from "./app-types";
import { ExposureChart } from "./ExposureChart";
import { TradeCardModal } from "./TradeCardModal";
import { MarketChart, type ChartOverlay } from "./charts/MarketChart";
import { Button, Empty, Meter, NumberField, Panel, Row, Segmented, Spinner, Stat, Tag, Td, Th, cx, toneOf } from "./ui";

export function TradeView(props: ViewProps) {
  const { overview, market } = props;
  // ?position=<address> (from the landing-page quick trade) opens with that position in focus.
  const initial = useSearchParams().get("position");
  const [selected, setSelected] = useState<string | null>(initial);
  if (!market) return null;

  const open = overview.positions.filter((p) => p.isOpen);
  const focus = open.find((p) => p.address === selected && p.symbol === market.symbol) ?? null;

  return (
    <MarketTrade
      key={market.symbol}
      {...props}
      market={market}
      focus={focus}
      onClearFocus={() => setSelected(null)}
      positions={
        <PositionsPanel
          {...props}
          selected={focus?.address ?? null}
          onSelect={(p) => {
            if (p.symbol !== market.symbol) props.selectMarket(p.symbol);
            setSelected(p.address === focus?.address ? null : p.address);
          }}
        />
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Chart + order ticket for one market (remounted when the market changes)
// ---------------------------------------------------------------------------

/** ?side=long&collateral=100&leverage=5&bandLow=58.1&bandHigh=60.2 — each value checked, bad ones ignored. */
function readPrefill(params: URLSearchParams, maxLeverage: number) {
  const num = (key: string) => {
    const n = Number(params.get(key));
    return params.has(key) && Number.isFinite(n) && n > 0 ? n : null;
  };
  const sideParam = params.get("side");
  const collateral = num("collateral");
  const leverage = num("leverage");
  const low = num("bandLow");
  const high = num("bandHigh");
  return {
    side: sideParam === "long" || sideParam === "short" ? (sideParam as "long" | "short") : null,
    collateral: collateral !== null ? String(collateral) : null,
    leverage: leverage !== null ? Math.min(Math.max(1, Math.round(leverage * 10) / 10), maxLeverage) : null,
    band: low !== null && high !== null && high > low ? { low: String(low), high: String(high) } : null,
  };
}

const SLIPPAGE_OPTIONS = [
  { value: "10", label: "0.1%" },
  { value: "50", label: "0.5%" },
  { value: "100", label: "1%" },
];

function MarketTrade({
  overview,
  market,
  send,
  connect,
  refresh,
  notify,
  actionBlock,
  focus,
  onClearFocus,
  positions,
}: ViewProps & {
  market: PerpMarketView;
  focus: BandPositionView | null;
  onClearFocus: () => void;
  positions: React.ReactNode;
}) {
  // An approval link (from the agent server or the Telegram bot) prefills the ticket; the user
  // still reviews it and signs in their own wallet.
  const prefill = readPrefill(useSearchParams(), market.maxLeverage);
  const [side, setSide] = useState<"long" | "short">(prefill.side ?? "long");
  const [collateral, setCollateral] = useState(prefill.collateral ?? (overview.cluster === "mainnet-beta" ? "100" : "500"));
  const [leverage, setLeverage] = useState(prefill.leverage ?? Math.min(5, market.maxLeverage));
  const [autoBand, setAutoBand] = useState(!prefill.band);
  const [bandInputs, setBandInputs] = useState(prefill.band ?? { low: "", high: "" });
  const [slippage, setSlippage] = useState("50");
  const [busy, setBusy] = useState(false);
  const telegram = useTelegram();

  const isLong = side === "long";
  const price = market.price;
  const digits = priceDigits(price);
  const autoValues = computeSmartBand(price, isLong, leverage);
  const bandLow = autoBand ? autoValues.bandLow : Number(bandInputs.low);
  const bandHigh = autoBand ? autoValues.bandHigh : Number(bandInputs.high);
  const collateralUsdc = Number(collateral) || 0;
  const maxBaseQty = price > 0 ? (collateralUsdc * leverage) / price : 0;

  const preview = validateBandPreview({
    collateralUsdc,
    maxBaseQty,
    entryPrice: price,
    bandLow,
    bandHigh,
    isLong,
    rebalanceFeeBps: market.rebalanceFeeBps,
    takerFeeBps: market.takerFeeBps,
    maxLeverage: market.maxLeverage,
  });

  let blocker: string | null = null;
  if (market.paused) blocker = `${market.symbol} is paused for new positions`;
  else if (market.priceStale) blocker = "Waiting for a fresh oracle price";
  else if (!preview.valid) blocker = preview.reason;
  else if (market.maxPositionNotional !== null && preview.notional > market.maxPositionNotional)
    blocker = `Positions are capped at ${formatUsd(market.maxPositionNotional)} notional`;
  else if (preview.notional > market.openInterestCapacity)
    blocker = `The pool can back ${formatCompactUsd(market.openInterestCapacity)} more notional on this market`;
  else if (overview.walletMode !== "none" && collateralUsdc > overview.walletUsdc) blocker = "Not enough USDC";

  const editBand = (field: "low" | "high", value: string) => {
    const next = autoBand
      ? { low: String(autoValues.bandLow), high: String(autoValues.bandHigh) }
      : { ...bandInputs };
    next[field] = value;
    setBandInputs(next);
    setAutoBand(false);
  };

  const distance = (p: number) => (price > 0 && p > 0 ? `${(((p - price) / price) * 100).toFixed(1)}%` : "");

  const submit = async () => {
    if (needsConnect) return connect();
    setBusy(true);
    try {
      const res = await send<{ positionId: number }>("/api/open", {
        symbol: market.symbol,
        collateralUsdc,
        leverage,
        isLong,
        bandLow,
        bandHigh,
        slippageBps: Number(slippage),
      });
      notify({
        tone: "ok",
        title: `Opened ${side} ${market.symbol} #${res.positionId}`,
        detail: `${formatUsd(collateralUsdc)} at ${leverage.toFixed(1)}x, band ${formatPrice(bandLow)}–${formatPrice(bandHigh)}`,
        signature: res.signature,
      });
      await refresh();
    } catch (err) {
      notify({ tone: "error", title: "Couldn't open the position", detail: errorMessage(err, "Transaction failed") });
    } finally {
      setBusy(false);
    }
  };

  const needsConnect = actionBlock?.fix === "connect";
  const buttonDisabled = busy || (!needsConnect && (actionBlock !== null || blocker !== null));
  const buttonLabel =
    needsConnect
      ? "Connect wallet"
      : actionBlock
        ? actionBlock.reason
        : `Open ${side} · ${leverage.toFixed(1)}x`;

  const ovEntry = focus ? focus.entryPrice : price;
  const ovLow = focus ? focus.bandLow : bandLow;
  const ovHigh = focus ? focus.bandHigh : bandHigh;
  const ovLiq = focus ? focus.hardPerpLiqPrice : preview.notional > 0 ? preview.hardLiqPrice : undefined;
  const ovLabel = focus ? `position #${focus.positionId}` : "order preview";
  const ovValid = Boolean(focus) || preview.valid;
  const overlay: ChartOverlay | null =
    ovValid && ovHigh > ovLow ? { entry: ovEntry, bandLow: ovLow, bandHigh: ovHigh, hardLiq: ovLiq, label: ovLabel } : null;

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
      {/* Phones flatten both columns (display: contents) and reorder: chart, order form, exposure, positions, oracle. */}
      <div className="min-w-0 space-y-3 max-lg:contents">
        <div className="min-w-0 max-lg:order-1">
          <MarketChart market={market} overlay={overlay} />
        </div>
        <Panel
          className="max-lg:order-3"
          title={
            focus ? (
              <span className="flex items-center gap-2">
                Position #{focus.positionId}
                <Tag tone={focus.isLong ? "up" : "down"}>{focus.isLong ? "Long" : "Short"}</Tag>
              </span>
            ) : (
              "Exposure profile"
            )
          }
          actions={
            focus ? (
              <Button size="sm" variant="ghost" onClick={onClearFocus}>
                Show order preview
              </Button>
            ) : (
              <span className="text-[12px] text-fg-3">Order preview</span>
            )
          }
        >
          {focus ? (
            <>
              <ExposureChart
                isLong={focus.isLong}
                bandLow={focus.bandLow}
                bandHigh={focus.bandHigh}
                entryPrice={focus.entryPrice}
                markPrice={focus.currentPrice}
                hardLiqPrice={focus.hardPerpLiqPrice}
              />
              <div className="mt-4 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-3 xl:grid-cols-6">
                <Stat label="Equity" value={formatUsd(focus.liveEquity)} sub={`of ${formatUsd(focus.collateralDeposited)} collateral`} />
                <Stat label="Unrealized PnL" value={formatSignedUsd(focus.unrealizedPnl)} tone={toneOf(focus.unrealizedPnl)} />
                <Stat label="Exposure" value={`${focus.exposurePct.toFixed(0)}%`} sub={`${formatQty(focus.activeBaseQty)} of ${formatQty(focus.maxBaseQty)}`} />
                <Stat label="Lowest exposure" value={`${focus.minWeightPctSeen.toFixed(0)}%`} />
                <Stat label="Rebalances" value={focus.rebalanceTicks} />
                <Stat label="Fees paid" value={formatUsd(focus.rebalanceFeesPaid + focus.takerFeesPaid)} />
              </div>
            </>
          ) : (
            <ExposureChart
              isLong={isLong}
              bandLow={bandLow}
              bandHigh={bandHigh}
              entryPrice={price}
              markPrice={price}
              hardLiqPrice={preview.notional > 0 ? preview.hardLiqPrice : undefined}
            />
          )}
        </Panel>
        <div className="min-w-0 max-lg:order-4">{positions}</div>
      </div>

      <div className="min-w-0 space-y-3 max-lg:contents">
        <Panel title="New position" className="max-lg:order-2">
          <div className="space-y-4">
            <Segmented
              className="w-full"
              value={side}
              onChange={(v) => {
                setSide(v);
                setAutoBand(true);
              }}
              options={[
                { value: "long", label: "Long", tone: "up" },
                { value: "short", label: "Short", tone: "down" },
              ]}
            />

            <NumberField
              id="collateral"
              label="Collateral"
              suffix="USDC"
              value={collateral}
              onChange={setCollateral}
              min={0}
              invalid={overview.walletMode !== "none" && collateralUsdc > overview.walletUsdc}
              hint={
                overview.walletMode !== "none" ? (
                  <button
                    type="button"
                    className="hover:text-fg-2"
                    onClick={() => setCollateral(String(Math.floor(overview.walletUsdc * 100) / 100))}
                  >
                    Balance {formatUsd(overview.walletUsdc)}
                  </button>
                ) : undefined
              }
            />

            <div className="space-y-2">
              <div className="flex items-baseline justify-between text-[12px]">
                <label htmlFor="leverage" className="text-fg-2">
                  Leverage
                </label>
                <span className="text-[13px] font-medium text-fg">{leverage.toFixed(1)}x</span>
              </div>
              <input
                id="leverage"
                type="range"
                min={1}
                max={market.maxLeverage}
                step={0.5}
                value={leverage}
                onChange={(e) => setLeverage(Number(e.target.value))}
                className="w-full"
              />
              <div className="flex justify-between text-[11px] text-fg-3">
                <span>1x</span>
                <span>{market.maxLeverage}x</span>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-baseline justify-between text-[12px]">
                <span className="text-fg-2">Protection band</span>
                {autoBand ? (
                  <span className="text-fg-3">Suggested for {leverage.toFixed(1)}x</span>
                ) : (
                  <button type="button" className="text-fg-3 hover:text-fg-2" onClick={() => setAutoBand(true)}>
                    Use suggested
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <NumberField
                  id="band-low"
                  label="Low"
                  hint={distance(bandLow)}
                  value={autoBand ? String(autoValues.bandLow) : bandInputs.low}
                  onChange={(v) => editBand("low", v)}
                  step={10 ** -digits}
                  invalid={!preview.valid && preview.notional > 0}
                />
                <NumberField
                  id="band-high"
                  label="High"
                  hint={distance(bandHigh)}
                  value={autoBand ? String(autoValues.bandHigh) : bandInputs.high}
                  onChange={(v) => editBand("high", v)}
                  step={10 ** -digits}
                  invalid={!preview.valid && preview.notional > 0}
                />
              </div>
              <p className="text-[12px] leading-relaxed text-fg-3">
                {isLong
                  ? `Full size above ${formatPrice(bandHigh)}; size falls to zero by ${formatPrice(bandLow)} and comes back if price recovers.`
                  : `Full size below ${formatPrice(bandLow)}; size falls to zero by ${formatPrice(bandHigh)} and comes back if price falls again.`}
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between text-[12px]">
                <span className="text-fg-2">Worst case through the band</span>
                <span className={cx(preview.riskUsedPct > 100 ? "text-down" : "text-fg")}>
                  {preview.notional > 0 ? `${formatUsd(preview.worstCaseLoss)} · ${((preview.worstCaseLoss / Math.max(collateralUsdc, 1e-9)) * 100).toFixed(0)}%` : "—"}
                </span>
              </div>
              <Meter pct={preview.riskUsedPct} tone={preview.riskUsedPct > 100 ? "down" : "band"} />
              <div className="text-[11px] text-fg-3">The protocol allows at most 92% of collateral, fees included.</div>
            </div>

            <div className="border-t border-line pt-3">
              <Row label="Size" value={`${formatQty(maxBaseQty)} ${market.base}`} />
              <Row label="Notional" value={formatUsd(preview.notional)} />
              <Row label="Entry" value={`≈ ${formatPrice(price)}`} />
              <Row label="Taker fee" value={formatUsd(preview.takerFee)} />
              <Row
                label="Standard perp liquidation"
                value={preview.notional > 0 ? formatPrice(preview.hardLiqPrice) : "—"}
                tone="muted"
              />
              <div className="flex items-center justify-between pt-1.5 text-[13px]">
                <span className="text-fg-3">Max slippage</span>
                <Segmented size="sm" value={slippage} onChange={setSlippage} options={SLIPPAGE_OPTIONS} />
              </div>
            </div>

            <Button
              size="lg"
              variant={needsConnect ? "primary" : isLong ? "long" : "short"}
              className="w-full"
              disabled={buttonDisabled}
              onClick={submit}
            >
              {busy && <Spinner />}
              {buttonLabel}
            </Button>
            {!actionBlock && blocker && <p className="-mt-2 text-[12px] text-down">{blocker}</p>}
            {telegram && (
              <div className="space-y-1.5">
                <Button
                  size="lg"
                  variant="primary"
                  className="w-full"
                  onClick={() =>
                    openOutside(
                      solflareBrowseUrl(
                        shareableUrl({
                          tab: "trade",
                          market: market.symbol,
                          side,
                          collateral: String(collateralUsdc),
                          leverage: String(leverage),
                          ...(autoBand ? {} : { bandLow: String(bandLow), bandHigh: String(bandHigh) }),
                        })
                      )
                    )
                  }
                >
                  Sign with my wallet in Solflare
                </Button>
                <p className="text-[12px] leading-relaxed text-fg-3">
                  Telegram can&apos;t reach your wallet, so this opens the same ticket in the Solflare app, where you sign.
                  {overview.walletMode === "demo" && " The button above trades from the shared demo account."}
                </p>
              </div>
            )}
          </div>
        </Panel>

        {overview.features.oracleControls && market.oracleSource === "manual" && (
          <div className="min-w-0 max-lg:order-5">
            <OraclePanel key={market.symbol} market={market} notify={notify} refresh={refresh} />
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Test oracle (manual markets on localnet/devnet only)
// ---------------------------------------------------------------------------

function OraclePanel({
  market,
  notify,
  refresh,
}: {
  market: PerpMarketView;
  notify: ViewProps["notify"];
  refresh: ViewProps["refresh"];
}) {
  const digits = priceDigits(market.price);
  const [target, setTarget] = useState(market.price.toFixed(digits));
  const [busy, setBusy] = useState(false);

  const apply = async () => {
    setBusy(true);
    try {
      const res = await postJson<{ rebalancedCount: number; settledCount: number; failedCount: number }>("/api/shock", {
        symbol: market.symbol,
        newPrice: Number(target),
      });
      notify({
        tone: res.failedCount ? "error" : "ok",
        title: `${market.symbol} set to ${formatPrice(Number(target))}`,
        detail: `Rebalanced ${res.rebalancedCount} position${res.rebalancedCount === 1 ? "" : "s"}${
          res.settledCount ? `, settled ${res.settledCount} empty` : ""
        }${res.failedCount ? `, ${res.failedCount} failed` : ""}`,
      });
      await refresh();
    } catch (err) {
      notify({ tone: "error", title: "Price update failed", detail: errorMessage(err, "Request failed") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Test oracle" actions={<Tag>Localnet</Tag>}>
      <p className="mb-3 text-[12px] leading-relaxed text-fg-3">
        Move this market&apos;s price, then rebalance every open position the way a keeper does after an oracle update.
      </p>
      <div className="mb-2 grid grid-cols-4 gap-1">
        {[-10, -5, 5, 10].map((pct) => (
          <Button
            key={pct}
            size="sm"
            variant="ghost"
            className="border border-line"
            onClick={() => setTarget((market.price * (1 + pct / 100)).toFixed(digits))}
          >
            {pct > 0 ? "+" : ""}
            {pct}%
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        <div className="flex-1">
          <NumberField id="oracle-price" label="New price" value={target} onChange={setTarget} step={10 ** -digits} />
        </div>
        <Button className="mt-[22px] h-9" onClick={apply} disabled={busy || !(Number(target) > 0)}>
          {busy && <Spinner />}
          Apply
        </Button>
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Positions
// ---------------------------------------------------------------------------

function PositionsPanel({
  overview,
  send,
  refresh,
  notify,
  selected,
  onSelect,
}: ViewProps & { selected: string | null; onSelect: (p: BandPositionView) => void }) {
  const [view, setView] = useState<"open" | "history">("open");
  const [closing, setClosing] = useState<string | null>(null);
  const [share, setShare] = useState<BandPositionView | null>(null);
  const open = overview.positions.filter((p) => p.isOpen);
  const closed = overview.positions.filter((p) => !p.isOpen);
  // Prefer the refreshed (closed) copy of the position being shared.
  const shareTarget = share ? (overview.positions.find((p) => p.address === share.address) ?? share) : null;

  const close = async (p: BandPositionView) => {
    setClosing(p.address);
    try {
      const res = await send<{ positionId: number }>("/api/close", { symbol: p.symbol, positionId: p.positionId });
      notify({ tone: "ok", title: `Closed ${p.symbol} #${p.positionId}`, signature: res.signature });
      await refresh();
      setShare(p);
    } catch (err) {
      notify({ tone: "error", title: "Couldn't close the position", detail: errorMessage(err, "Transaction failed") });
    } finally {
      setClosing(null);
    }
  };

  return (
    <>
      {shareTarget && <TradeCardModal position={shareTarget} onClose={() => setShare(null)} />}
      <Panel
        bodyClassName="overflow-x-auto"
        title={
          <Segmented
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: "open", label: `Open ${open.length || ""}`.trim() },
              { value: "history", label: "History" },
            ]}
          />
        }
        actions={overview.walletAddress ? <span className="text-[12px] text-fg-3">{overview.walletMode === "demo" ? "Demo account" : "Your wallet"}</span> : undefined}
      >
        {overview.walletMode === "none" ? (
          <Empty>Connect a wallet to see your positions.</Empty>
        ) : view === "open" ? (
          open.length === 0 ? (
            <Empty>No open positions.</Empty>
          ) : (
            <table className="w-full">
              <thead>
                <tr>
                  <Th>Market</Th>
                  <Th>Exposure</Th>
                  <Th align="right">Size</Th>
                  <Th align="right">Entry</Th>
                  <Th align="right">Mark</Th>
                  <Th align="right">Band</Th>
                  <Th align="right">Equity</Th>
                  <Th align="right">PnL</Th>
                  <Th align="right" />
                </tr>
              </thead>
              <tbody>
                {open.map((p) => (
                  <tr
                    key={p.address}
                    onClick={() => onSelect(p)}
                    className={cx("cursor-pointer transition-colors hover:bg-raised/60", selected === p.address && "bg-raised")}
                  >
                    <Td>
                      <div className="flex items-center gap-2">
                        <span className={cx("h-4 w-0.5 rounded-full", p.isLong ? "bg-up" : "bg-down")} />
                        <span className="font-medium">{p.symbol}</span>
                        <span className={cx("text-[12px]", p.isLong ? "text-up" : "text-down")}>{p.isLong ? "Long" : "Short"}</span>
                        <span className="text-[12px] text-fg-3">#{p.positionId}</span>
                      </div>
                    </Td>
                    <Td>
                      <div className="flex w-28 items-center gap-2">
                        <Meter pct={p.exposurePct} tone={p.exposurePct < 99.5 ? "band" : "neutral"} />
                        <span className="w-9 shrink-0 text-right text-[12px] text-fg-2">{p.exposurePct.toFixed(0)}%</span>
                      </div>
                    </Td>
                    <Td align="right">{formatQty(p.activeBaseQty)}</Td>
                    <Td align="right">{formatPrice(p.entryPrice)}</Td>
                    <Td align="right">{formatPrice(p.currentPrice)}</Td>
                    <Td align="right" className="text-band">
                      {formatPrice(p.bandLow)}–{formatPrice(p.bandHigh)}
                    </Td>
                    <Td align="right">{formatUsd(p.liveEquity)}</Td>
                    <Td align="right" className={cx(toneOf(p.unrealizedPnl) === "up" ? "text-up" : toneOf(p.unrealizedPnl) === "down" ? "text-down" : "text-fg-2")}>
                      {formatSignedUsd(p.unrealizedPnl)}
                    </Td>
                    <Td align="right">
                      <Button
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          void close(p);
                        }}
                        disabled={closing !== null}
                      >
                        {closing === p.address && <Spinner />}
                        Close
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : closed.length === 0 ? (
          <Empty>No closed positions yet.</Empty>
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <Th>Market</Th>
                <Th align="right">Collateral</Th>
                <Th align="right">Payout</Th>
                <Th align="right">Realized PnL</Th>
                <Th align="right">Fees</Th>
                <Th align="right">Rebalances</Th>
                <Th align="right">Closed</Th>
                <Th align="right" />
              </tr>
            </thead>
            <tbody>
              {closed.map((p) => (
                <tr key={p.address}>
                  <Td>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{p.symbol}</span>
                      <span className={cx("text-[12px]", p.isLong ? "text-up" : "text-down")}>{p.isLong ? "Long" : "Short"}</span>
                      <span className="text-[12px] text-fg-3">#{p.positionId}</span>
                    </div>
                  </Td>
                  <Td align="right">{formatUsd(p.collateralDeposited)}</Td>
                  <Td align="right">{formatUsd(p.settledPayout ?? 0)}</Td>
                  <Td align="right" className={cx(toneOf(p.realizedPnl ?? 0) === "up" ? "text-up" : toneOf(p.realizedPnl ?? 0) === "down" ? "text-down" : "text-fg-2")}>
                    {formatSignedUsd(p.realizedPnl ?? 0)}
                  </Td>
                  <Td align="right">{formatUsd(p.rebalanceFeesPaid + p.takerFeesPaid)}</Td>
                  <Td align="right">{p.rebalanceTicks}</Td>
                  <Td align="right" className="text-fg-3">
                    {p.closedAt ? new Date(p.closedAt * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"}
                  </Td>
                  <Td align="right">
                    <Button size="sm" onClick={() => setShare(p)}>
                      Share
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </>
  );
}
