"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { formatAge, formatCompactUsd, formatPrice, formatUsd, shortAddress } from "../lib/band-math";
import { errorMessage, postJson } from "../lib/client";
import { clusterLabel, explorerUrl } from "../lib/explorer";
import type { PerpMarketView, WicklessOverview } from "../lib/types";
import type { Toast, ViewProps } from "./app-types";
import { LiquidityView } from "./LiquidityView";
import { ReplayView } from "./ReplayView";
import { TradeView } from "./TradeView";
import { Button, Dot, Notice, Spinner, Tag, Wordmark, cx } from "./ui";
import { useWicklessActions } from "./useWicklessActions";

type Tab = "trade" | "liquidity" | "replay";

function parseTab(value: string | null): Tab {
  if (value === "liquidity" || value === "lp") return "liquidity";
  if (value === "replay") return "replay";
  return "trade";
}

// Mainnet risk acknowledgement, persisted per browser.
const RISK_KEY = "wickless.risk-ack.v1";
const RISK_EVENT = "wickless-risk-ack";
function subscribeRisk(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(RISK_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(RISK_EVENT, cb);
  };
}
function useRiskAcknowledged(): [boolean, () => void] {
  const acked = useSyncExternalStore(
    subscribeRisk,
    () => window.localStorage.getItem(RISK_KEY) === "1",
    () => false
  );
  const acknowledge = useCallback(() => {
    window.localStorage.setItem(RISK_KEY, "1");
    window.dispatchEvent(new Event(RISK_EVENT));
  }, []);
  return [acked, acknowledge];
}

export function WicklessApp() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = parseTab(searchParams.get("tab"));
  const symbolParam = searchParams.get("market") ?? searchParams.get("symbol");
  const { wallet, send, connect } = useWicklessActions();
  const [riskAcked, acknowledgeRisk] = useRiskAcknowledged();

  const [overview, setOverview] = useState<WicklessOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [faucetBusy, setFaucetBusy] = useState(false);
  const [demoDismissed, setDemoDismissed] = useState(false);
  const requestSeq = useRef(0);
  const toastSeq = useRef(0);

  const fetchOverview = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const res = await fetch(`/api/overview${wallet ? `?wallet=${wallet}` : ""}`, { cache: "no-store" });
      const data = (await res.json()) as WicklessOverview;
      if (seq === requestSeq.current && res.ok) setOverview(data);
    } catch {
      if (seq === requestSeq.current) {
        setOverview((prev) => (prev ? { ...prev, online: false, error: "The app server is unreachable" } : prev));
      }
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [wallet]);

  useEffect(() => {
    const first = setTimeout(fetchOverview, 0);
    const timer = setInterval(fetchOverview, 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [fetchOverview]);

  const notify = useCallback((t: Omit<Toast, "id">) => {
    const id = ++toastSeq.current;
    setToasts((prev) => [...prev.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), t.tone === "error" ? 9_000 : 6_000);
  }, []);

  const setParam = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set(key, value);
    params.delete("symbol");
    router.replace(`/app?${params.toString()}`, { scroll: false });
  };

  const markets = overview?.markets ?? [];
  const market: PerpMarketView | null = markets.find((m) => m.symbol === symbolParam) ?? markets[0] ?? null;
  const isMainnet = overview?.cluster === "mainnet-beta";
  const features = overview?.features;
  const tabs: { id: Tab; label: string }[] = [
    { id: "trade", label: "Trade" },
    { id: "liquidity", label: "Liquidity" },
    ...(features?.replay ? [{ id: "replay" as const, label: "Wick replay" }] : []),
  ];
  const activeTab = tabs.some((t) => t.id === tab) ? tab : "trade";

  const actionBlock = useMemo<ViewProps["actionBlock"]>(() => {
    if (!overview) return { reason: "Loading" };
    if (overview.walletMode === "none") return { reason: "Connect a wallet to continue", fix: "connect" };
    if (isMainnet && !riskAcked) return { reason: "Acknowledge the risk notice first", fix: "acknowledge" };
    if (overview.protocol?.paused) return { reason: "The protocol is paused for new risk" };
    return null;
  }, [overview, isMainnet, riskAcked]);

  const fundAccount = async () => {
    setFaucetBusy(true);
    try {
      const res = await postJson<{ amountUsdc: number; solAirdropped: number }>("/api/faucet", {
        wallet: wallet ?? undefined,
        amountUsdc: 5_000,
      });
      notify({
        tone: "ok",
        title: `Minted ${formatUsd(res.amountUsdc)} test USDC`,
        detail: res.solAirdropped ? `Plus ${res.solAirdropped} SOL for fees` : undefined,
      });
      await fetchOverview();
    } catch (err) {
      notify({ tone: "error", title: "Faucet failed", detail: errorMessage(err, "Could not mint test USDC") });
    } finally {
      setFaucetBusy(false);
    }
  };

  const viewProps: ViewProps | null = overview
    ? {
        overview,
        market,
        selectMarket: (s) => setParam("market", s),
        send,
        connect,
        refresh: fetchOverview,
        notify,
        actionBlock,
      }
    : null;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-canvas">
        <div className="mx-auto flex h-12 max-w-[1440px] items-center gap-3 px-4 sm:gap-6">
          <Link href="/" aria-label="Wickless home" className="shrink-0">
            <Wordmark compactOnMobile />
          </Link>
          <nav className="flex h-full min-w-0 items-stretch gap-0.5 overflow-x-auto" aria-label="Sections">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setParam("tab", t.id)}
                aria-current={activeTab === t.id ? "page" : undefined}
                className={cx(
                  "relative whitespace-nowrap px-2 text-[13px] font-medium transition-colors sm:px-2.5",
                  activeTab === t.id ? "text-fg" : "text-fg-3 hover:text-fg-2"
                )}
              >
                {t.label}
                {activeTab === t.id && <span className="absolute inset-x-2.5 -bottom-px h-px bg-fg" />}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-3">
            {overview && (
              <span
                className="hidden items-center gap-2 text-[12px] text-fg-3 md:inline-flex"
                title={overview.online ? `${overview.rpcUrl} · slot ${overview.slot}` : overview.error}
              >
                <Dot tone={overview.online ? (isMainnet ? "up" : "band") : "down"} />
                <span className="text-fg-2">{clusterLabel(overview.cluster)}</span>
                {overview.online && <span>#{overview.slot.toLocaleString("en-US")}</span>}
              </span>
            )}
            {overview && overview.walletMode !== "none" && (
              <span className="hidden items-center gap-2 border-l border-line pl-3 text-[12px] sm:inline-flex">
                {overview.walletMode === "demo" && <Tag>Demo account</Tag>}
                <span className="text-fg-3">USDC</span>
                <span className="font-medium text-fg">{formatUsd(overview.walletUsdc)}</span>
                {features?.faucet && (
                  <Button size="sm" variant="ghost" onClick={fundAccount} disabled={faucetBusy}>
                    {faucetBusy ? <Spinner /> : null}
                    Get test USDC
                  </Button>
                )}
              </span>
            )}
            <WalletMultiButton />
          </div>
        </div>
      </header>

      {/* Banners */}
      <div className="mx-auto w-full max-w-[1440px] space-y-2 px-4 empty:hidden [&:not(:empty)]:pt-3">
        {overview && !overview.online && (
          <Notice tone="error" action={<Button size="sm" onClick={fetchOverview}>Retry</Button>}>
            Can&apos;t reach Solana at {overview.rpcUrl}
            {overview.error ? ` — ${overview.error}` : ""}.
            {overview.cluster === "localnet" && " Start the validator with npm run localnet."}
          </Notice>
        )}
        {overview?.protocol?.paused && (
          <Notice tone="warn">
            The protocol is paused: new positions and deposits are disabled. Closing positions and withdrawing stay open.
          </Notice>
        )}
        {isMainnet && !riskAcked && (
          <Notice tone="warn" action={<Button size="sm" variant="primary" onClick={acknowledgeRisk}>I understand</Button>}>
            Wickless is unaudited software in a guarded launch with capped markets. Positions can lose most of their
            collateral if price moves through the band, and LP capital takes the other side of every trade. Only use
            funds you can afford to lose.
          </Notice>
        )}
        {overview?.walletMode === "demo" && !demoDismissed && (
          <Notice action={<Button size="sm" variant="ghost" onClick={() => setDemoDismissed(true)}>Dismiss</Button>}>
            You&apos;re trading from a shared demo account ({shortAddress(overview.demoTraderAddress ?? "")}) that the
            server signs for. Connect a wallet to trade from your own.
          </Notice>
        )}
      </div>

      {/* Market bar */}
      {overview && market && activeTab !== "replay" && (
        <MarketBar markets={markets} market={market} onSelect={(s) => setParam("market", s)} />
      )}

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pb-10 pt-3">
        {loading && !overview ? (
          <div className="flex h-64 items-center justify-center gap-2 text-[13px] text-fg-3">
            <Spinner /> Loading markets
          </div>
        ) : !overview ? null : markets.length === 0 && activeTab !== "replay" ? (
          <div className="rounded-md border border-line bg-surface px-6 py-16 text-center">
            <p className="text-[14px] text-fg">No markets on {clusterLabel(overview.cluster)} yet</p>
            <p className="mt-1 text-[13px] text-fg-3">
              {overview.cluster === "localnet"
                ? "The app creates them on first load once the validator is running with the program deployed."
                : "An operator creates markets with npm run admin -- create-markets."}
            </p>
          </div>
        ) : activeTab === "trade" ? (
          <TradeView {...viewProps!} />
        ) : activeTab === "liquidity" ? (
          <LiquidityView {...viewProps!} />
        ) : (
          <ReplayView {...viewProps!} />
        )}
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-3 text-[12px] text-fg-3">
          <span>
            Program{" "}
            {overview ? (
              <a
                className="font-mono text-fg-2 hover:text-fg"
                href={explorerUrl("address", overview.programId, overview.cluster, overview.rpcUrl)}
                target="_blank"
                rel="noreferrer"
              >
                {shortAddress(overview.programId)}
              </a>
            ) : (
              "—"
            )}
          </span>
          <span>Unaudited. Prices from {overview?.cluster === "localnet" ? "an admin-set test oracle" : "Pyth"}.</span>
        </div>
      </footer>

      <Toasts toasts={toasts} overview={overview} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </div>
  );
}

function MarketBar({
  markets,
  market,
  onSelect,
}: {
  markets: PerpMarketView[];
  market: PerpMarketView;
  onSelect: (symbol: string) => void;
}) {
  const oi = market.longNotional + market.shortNotional;
  return (
    <div className="border-b border-line">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-8 gap-y-3 px-4 py-3">
        <div className="flex items-center gap-1" role="tablist" aria-label="Markets">
          {markets.map((m) => (
            <button
              key={m.symbol}
              type="button"
              role="tab"
              aria-selected={m.symbol === market.symbol}
              onClick={() => onSelect(m.symbol)}
              className={cx(
                "h-8 rounded-sm px-3 text-[13px] font-medium transition-colors",
                m.symbol === market.symbol ? "bg-raised text-fg" : "text-fg-3 hover:text-fg-2"
              )}
            >
              {m.symbol}
            </button>
          ))}
        </div>

        <div className="flex items-baseline gap-2">
          <span className="text-[20px] font-medium tracking-tight">{formatPrice(market.price)}</span>
          <span className="text-[12px] text-fg-3">
            {market.oracleSource === "pyth" ? "Pyth" : "Test oracle"} · {formatAge(market.priceAgeSecs)} ago
          </span>
          {market.priceStale && <Tag tone="warn">Price stale</Tag>}
          {market.paused && <Tag tone="warn">Paused</Tag>}
        </div>

        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-[12px]">
          <BarStat label="Open interest" value={formatCompactUsd(oi)} />
          <BarStat
            label="Long / short"
            value={
              <>
                <span className="text-up">{formatCompactUsd(market.longNotional)}</span>
                <span className="text-fg-3"> / </span>
                <span className="text-down">{formatCompactUsd(market.shortNotional)}</span>
              </>
            }
          />
          <BarStat label="LP pool" value={formatCompactUsd(market.lpValue)} />
          <BarStat label="Utilization" value={`${market.utilizationPct.toFixed(1)}%`} />
          <BarStat label="Max leverage" value={`${market.maxLeverage}x`} />
          <BarStat
            label="Fees"
            value={`${(market.takerFeeBps / 100).toFixed(2)}% taker · ${(market.rebalanceFeeBps / 100).toFixed(2)}% rebalance`}
          />
          {market.maxPositionNotional !== null && <BarStat label="Max position" value={formatCompactUsd(market.maxPositionNotional)} />}
        </dl>
      </div>
    </div>
  );
}

function BarStat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-fg-3">{label}</dt>
      <dd className="mt-0.5 text-[13px] text-fg">{value}</dd>
    </div>
  );
}

function Toasts({
  toasts,
  overview,
  onDismiss,
}: {
  toasts: Toast[];
  overview: WicklessOverview | null;
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto rounded-md border border-line-strong bg-raised px-3.5 py-3 text-[13px]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2">
              <span className="mt-1.5">
                <Dot tone={t.tone === "ok" ? "up" : "down"} />
              </span>
              <div className="min-w-0">
                <div className="font-medium text-fg">{t.title}</div>
                {t.detail && <div className="mt-0.5 break-words text-fg-2">{t.detail}</div>}
                {t.signature && overview && (
                  <a
                    href={explorerUrl("tx", t.signature, overview.cluster, overview.rpcUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-fg-3 underline decoration-line-strong underline-offset-2 hover:text-fg"
                  >
                    View transaction
                  </a>
                )}
              </div>
            </div>
            <button type="button" onClick={() => onDismiss(t.id)} className="text-fg-3 hover:text-fg" aria-label="Dismiss">
              ×
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
