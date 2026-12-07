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
import { MainnetWarning, NetworkSwitch, useNetworkChoice } from "./NetworkSwitch";
import { ReplayView } from "./ReplayView";
import { SigningOverlay } from "./SigningOverlay";
import { TradeView } from "./TradeView";
import { Button, Notice, Spinner, Tag, Wordmark, cx } from "./ui";
import { setSigningCluster, walletNetworkName } from "../lib/signing";
import { openOutside, shareableUrl, solflareBrowseUrl, useTelegram } from "../lib/telegram";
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
  const telegram = useTelegram();
  const tab = parseTab(searchParams.get("tab"));
  const symbolParam = searchParams.get("market") ?? searchParams.get("symbol");
  const { wallet, walletName, send, connect } = useWicklessActions();
  const [riskAcked, acknowledgeRisk] = useRiskAcknowledged();
  const [network, setNetwork] = useNetworkChoice();
  const [mainnetWarning, setMainnetWarning] = useState(false);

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
    // `network` travels in a cookie; it is a dependency so a switch refetches at once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet, network]);

  const switchNetwork = (next: typeof network) => {
    setMainnetWarning(false);
    if (next === network) return;
    requestSeq.current++; // drop any answer still in flight from the old network
    setOverview(null);
    setLoading(true);
    setNetwork(next);
  };
  const pickNetwork = (next: typeof network) => (next === "mainnet" ? setMainnetWarning(true) : switchNetwork(next));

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

  const cluster = overview?.cluster ?? null;
  useEffect(() => setSigningCluster(cluster), [cluster]);
  const walletNetwork = walletNetworkName(cluster);
  // Confirmed per wallet and cluster: a newly connected wallet, or a network switch, asks again.
  const [walletNetworkOkFor, setWalletNetworkOkFor] = useState<string | null>(null);
  const walletNetworkKey = `${wallet}:${cluster}`;
  const walletNetworkOk = walletNetworkOkFor === walletNetworkKey;

  const markets = overview?.markets ?? [];
  const market: PerpMarketView | null = markets.find((m) => m.symbol === symbolParam) ?? markets[0] ?? null;
  const isMainnet = overview?.cluster === "mainnet-beta";
  const features = overview?.features;
  const tabs: { id: Tab; label: string; short?: string }[] = [
    { id: "trade", label: "Trade" },
    { id: "liquidity", label: "Liquidity" },
    ...(features?.replay ? [{ id: "replay" as const, label: "Wick replay", short: "Replay" }] : []),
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
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/90 backdrop-blur-md">
        <div className="wrap-head flex h-14 items-stretch gap-3 sm:gap-5">
          <Link href="/" aria-label="Wickless home" className="flex shrink-0 items-center">
            <Wordmark compactOnMobile sub="perps terminal" />
          </Link>
          <span className="my-4 hidden w-px bg-line-strong sm:block" aria-hidden />
          <nav
            className="flex min-w-0 items-stretch overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            aria-label="Sections"
          >
            {tabs.map((t, i) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setParam("tab", t.id)}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "group relative flex items-center gap-2 whitespace-nowrap px-2 font-mono text-[11px] uppercase tracking-[0.04em] transition-colors sm:px-3.5 sm:text-[12px] sm:tracking-[0.1em]",
                    active ? "text-fg" : "text-fg-3 hover:text-fg-2"
                  )}
                >
                  <span className={cx("hidden text-[10px] sm:inline", active ? "text-band" : "text-fg-3/60")}>0{i + 1}</span>
                  {t.short ? (
                    <>
                      <span className="sm:hidden">{t.short}</span>
                      <span className="hidden sm:inline">{t.label}</span>
                    </>
                  ) : (
                    t.label
                  )}
                  <span
                    className={cx(
                      "absolute inset-x-2 bottom-0 h-[2px] transition-colors sm:inset-x-3.5",
                      active ? "bg-band shadow-[0_0_10px_rgba(255,178,36,0.6)]" : "bg-transparent group-hover:bg-line-strong"
                    )}
                  />
                </button>
              );
            })}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2.5">
            {overview && (
              <div className="hidden h-9 items-stretch border border-line-strong bg-surface font-mono text-[11.5px] md:flex">
                {overview.mainnetSwitch ? (
                  <NetworkSwitch defaultCluster={overview.defaultCluster} choice={network} online={overview.online} onPick={pickNetwork} />
                ) : (
                  <span className="flex items-center gap-2 px-3" title={overview.online ? `${overview.rpcUrl} · slot ${overview.slot}` : overview.error}>
                    <span className={cx("led", overview.online ? (isMainnet ? "led-on" : "led-band") : "led-off")} />
                    <span className="uppercase tracking-[0.08em] text-fg-2">{clusterLabel(overview.cluster)}</span>
                  </span>
                )}
                {overview.online && overview.slot > 0 && (
                  <span className="hidden items-center border-l border-line-strong px-3 text-fg-3 lg:flex" title={overview.rpcUrl}>
                    #{overview.slot.toLocaleString("en-US")}
                  </span>
                )}
                {overview.walletMode !== "none" && (
                  <span className="flex items-center gap-2.5 border-l border-line-strong px-3">
                    <span className="text-[10px] uppercase tracking-[0.12em] text-fg-3">{overview.walletMode === "demo" ? "Demo acct" : "Wallet"}</span>
                    <span className="font-semibold text-fg">{formatUsd(overview.walletUsdc)}</span>
                    <span className="text-fg-3">USDC</span>
                  </span>
                )}
                {features?.faucet && overview.walletMode !== "none" && (
                  <button
                    type="button"
                    onClick={fundAccount}
                    disabled={faucetBusy}
                    title="Mint test USDC to this account"
                    className="flex items-center gap-1.5 border-l border-line-strong px-3 font-semibold text-band transition-colors hover:bg-band-soft disabled:text-fg-3"
                  >
                    {faucetBusy ? <Spinner /> : <span aria-hidden>+</span>}
                    Test USDC
                  </button>
                )}
              </div>
            )}
            <WalletMultiButton />
          </div>
        </div>
        {/* Phones: the status strip above is hidden, so cluster, balance and the faucet get their own row. */}
        {overview && (
          <div className="flex h-10 items-stretch border-t border-line font-mono text-[11.5px] md:hidden">
            {overview.mainnetSwitch ? (
              <NetworkSwitch defaultCluster={overview.defaultCluster} choice={network} online={overview.online} onPick={pickNetwork} />
            ) : (
              <span className="flex items-center gap-2 px-3">
                <span className={cx("led", overview.online ? (isMainnet ? "led-on" : "led-band") : "led-off")} />
                <span className="uppercase tracking-[0.08em] text-fg-2">{clusterLabel(overview.cluster)}</span>
              </span>
            )}
            {overview.walletMode !== "none" && (
              <span className="flex min-w-0 items-center gap-2 border-l border-line px-3">
                <span className="text-[10px] uppercase tracking-[0.12em] text-fg-3">{overview.walletMode === "demo" ? "Demo" : "Wallet"}</span>
                <span className="truncate font-semibold text-fg">{formatUsd(overview.walletUsdc)}</span>
              </span>
            )}
            {features?.faucet && overview.walletMode !== "none" && (
              <button
                type="button"
                onClick={fundAccount}
                disabled={faucetBusy}
                className="ml-auto flex shrink-0 items-center gap-1.5 border-l border-line px-3 font-semibold text-band active:bg-band-soft disabled:text-fg-3"
              >
                {faucetBusy ? <Spinner /> : <span aria-hidden>+</span>}
                Test USDC
              </button>
            )}
          </div>
        )}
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
        {isMainnet && overview.mainnetSwitch && (
          <Notice tone="error" action={<Button size="sm" onClick={() => switchNetwork("default")}>Back to {clusterLabel(overview.defaultCluster)}</Button>}>
            <b className="font-semibold">You are on mainnet.</b> Funds here are real and the program is unaudited. Only use money you can afford to
            lose.
          </Notice>
        )}
        {isMainnet && !overview.mainnetSwitch && !riskAcked && (
          <Notice tone="warn" action={<Button size="sm" variant="primary" onClick={acknowledgeRisk}>I understand</Button>}>
            Wickless is unaudited software in a guarded launch with capped markets. Positions can lose most of their
            collateral if price moves through the band, and LP capital takes the other side of every trade. Only use
            funds you can afford to lose.
          </Notice>
        )}
        {wallet && overview?.online && walletNetwork && !walletNetworkOk && (
          <Notice
            tone="warn"
            action={<Button size="sm" variant="primary" onClick={() => setWalletNetworkOkFor(walletNetworkKey)}>My wallet is on {walletNetwork}</Button>}
          >
            <b className="font-semibold">Wickless is on {walletNetwork}. Set {walletName ?? "your wallet"} to {walletNetwork} too.</b>
            <span className="mt-1 block font-mono text-[12px] text-band">Settings → General → Network → {walletNetwork}</span>
            <span className="mt-1 block text-fg-2">
              On another network the wallet may block the trade or show a scam warning.
              {cluster === "devnet" && " Test funds only; your mainnet balance is not touched."}
            </span>
          </Notice>
        )}
        {telegram && !wallet && (
          <Notice
            action={
              <Button size="sm" variant="primary" onClick={() => openOutside(solflareBrowseUrl(shareableUrl()))}>
                Open in Solflare
              </Button>
            }
          >
            <b className="font-semibold">You&apos;re in Telegram.</b> Browse markets and build a ticket here, then sign it in the
            Solflare app with your own wallet.
            {overview?.walletMode === "demo" && " Trades from this page use the shared demo account."}
          </Notice>
        )}
        {overview?.walletMode === "demo" && !demoDismissed && !telegram && (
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
        ) : !overview ? null : isMainnet && overview.mainnetSwitch && overview.online && markets.length === 0 ? (
          <MainnetNotOpen backLabel={clusterLabel(overview.defaultCluster)} onBack={() => switchNetwork("default")} />
        ) : markets.length === 0 && activeTab !== "replay" ? (
          <div data-label="markets" className="frame px-6 py-16 text-center">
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

      {mainnetWarning && overview && (
        <MainnetWarning
          stayLabel={`Stay on ${clusterLabel(overview.defaultCluster).toLowerCase()}`}
          onStay={() => setMainnetWarning(false)}
          onConfirm={() => {
            acknowledgeRisk();
            switchNetwork("mainnet");
          }}
        />
      )}
      <SigningOverlay />
      <Toasts toasts={toasts} overview={overview} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </div>
  );
}

/** Mainnet is selectable before the program is deployed there; this is what it shows until then. */
function MainnetNotOpen({ backLabel, onBack }: { backLabel: string; onBack: () => void }) {
  return (
    <div data-label="mainnet" className="frame mx-auto max-w-[720px] px-6 py-12 sm:px-10 sm:py-16">
      <div className="font-mono text-[11.5px] font-semibold uppercase tracking-[0.14em] text-down">Mainnet beta · not open yet</div>
      <h2 className="mt-3 text-[clamp(26px,4vw,38px)] font-extrabold leading-[1.05] tracking-[-0.03em] text-fg">
        Nothing to trade here yet.
      </h2>
      <p className="mt-4 max-w-[58ch] text-[14.5px] leading-relaxed text-fg-2">
        The Wickless program is not deployed on mainnet yet. We plan to open it as a capped beta: small position limits, real USDC, a pause
        switch, and your own wallet signing every transaction. When it opens, the markets appear on this screen.
      </p>
      <p className="mt-3 max-w-[58ch] text-[14.5px] leading-relaxed text-fg-2">
        Everything works today on {backLabel.toLowerCase()} with free test USDC: open a band, add liquidity, and replay a wick on chain.
      </p>
      <div className="mt-7">
        <Button variant="primary" size="lg" onClick={onBack}>
          Back to {backLabel.toLowerCase()}
        </Button>
      </div>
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
                "h-8 border px-3 font-mono text-[12px] font-semibold tracking-[0.04em] transition-colors",
                m.symbol === market.symbol ? "border-band bg-band-soft text-band" : "border-transparent text-fg-3 hover:border-line-strong hover:text-fg-2"
              )}
            >
              {m.symbol}
            </button>
          ))}
        </div>

        <div className="flex items-baseline gap-2">
          <span className="font-mono text-[22px] font-bold tracking-tight text-fg">{formatPrice(market.price)}</span>
          <span className="font-mono text-[11px] text-fg-3">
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
      <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-fg-3">{label}</dt>
      <dd className="mt-1 font-mono text-[12.5px] text-fg">{value}</dd>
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
        <div
          key={t.id}
          className={cx(
            "pointer-events-auto border border-l-2 border-line-strong bg-surface px-3.5 py-3 text-[13px] shadow-[0_8px_30px_rgba(0,0,0,0.5)]",
            t.tone === "ok" ? "border-l-up" : "border-l-down"
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-fg">{t.title}</div>
                {t.detail && <div className="mt-0.5 break-words text-fg-2">{t.detail}</div>}
                {t.signature && overview && (
                  <a
                    href={explorerUrl("tx", t.signature, overview.cluster, overview.rpcUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1.5 inline-block font-mono text-[11.5px] text-band hover:underline"
                  >
                    View transaction
                  </a>
                )}
              </div>
            </div>
            <button type="button" onClick={() => onDismiss(t.id)} className="font-mono text-[11px] uppercase tracking-[0.1em] text-fg-3 hover:text-fg" aria-label="Dismiss">
              Close
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
