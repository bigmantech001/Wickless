"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { AlertCircle, CheckCircle2, Coins, Home, KeyRound, Radio, RefreshCw, Wallet } from "lucide-react";
import { formatUsd, shortAddress } from "../lib/band-math";
import { errorMessage, postJson } from "../lib/client";
import type { WicklessOverview } from "../lib/types";
import { LpVaultView } from "./LpVaultView";
import { PerpTerminalView } from "./PerpTerminalView";
import { WickReplayView } from "./WickReplayView";
import { useWicklessActions } from "./useWicklessActions";

type Tab = "terminal" | "lp" | "replay";

const TABS: { id: Tab; label: string }[] = [
  { id: "terminal", label: "Band Terminal" },
  { id: "lp", label: "LP Vault" },
  { id: "replay", label: "Flash-Wick Replay" },
];

function parseTab(value: string | null): Tab {
  return value === "lp" || value === "replay" ? value : "terminal";
}

export function WicklessApp() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = parseTab(searchParams.get("tab"));
  const initialSymbol = searchParams.get("symbol");
  const { wallet, walletName, send } = useWicklessActions();

  const [overview, setOverview] = useState<WicklessOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [faucetLoading, setFaucetLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const requestSeq = useRef(0);

  const fetchOverview = useCallback(async () => {
    const seq = ++requestSeq.current;
    try {
      const res = await fetch(`/api/overview${wallet ? `?wallet=${wallet}` : ""}`, {
        cache: "no-store",
      });
      const data = (await res.json()) as WicklessOverview;
      if (seq === requestSeq.current && res.ok) setOverview(data);
    } catch {
      if (seq === requestSeq.current) {
        setOverview((prev) => (prev ? { ...prev, online: false, error: "App server unreachable" } : prev));
      }
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [wallet]);

  // Poll the chain; the first load is scheduled like every other tick.
  useEffect(() => {
    const first = setTimeout(fetchOverview, 0);
    const timer = setInterval(fetchOverview, 12_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [fetchOverview]);

  const selectTab = (next: Tab) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    router.replace(`/app?${params.toString()}`, { scroll: false });
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await fetchOverview();
    } finally {
      setRefreshing(false);
    }
  };

  const handleFaucet = async () => {
    setFaucetLoading(true);
    setNotice(null);
    try {
      const res = await postJson<{ amountUsdc: number; solAirdropped: number }>("/api/faucet", {
        amountUsdc: 5000,
        wallet: wallet ?? undefined,
      });
      setNotice({
        type: "ok",
        text: `Minted ${formatUsd(res.amountUsdc)} test USDC${
          res.solAirdropped ? ` and airdropped ${res.solAirdropped} SOL` : ""
        } to ${wallet ? "your wallet" : "the demo trader"}.`,
      });
      await fetchOverview();
    } catch (err) {
      setNotice({ type: "err", text: errorMessage(err, "Faucet failed") });
    } finally {
      setFaucetLoading(false);
    }
  };

  // The overview belongs to whichever account was active when it was fetched.
  const accountReady =
    overview !== null &&
    (wallet ? overview.walletAddress === wallet : overview.walletMode === "demo");

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#07090d]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5 text-left">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-500/40 bg-emerald-500/15 font-mono text-base font-bold text-emerald-300">
                ∿
              </div>
              <div>
                <div className="text-base font-bold tracking-tight text-white">WICKLESS</div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  Soft-Liquidation Band Perps
                </div>
              </div>
            </Link>

            <nav className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0d1117] p-1">
              <Link
                href="/"
                className="inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-emerald-300"
              >
                <Home className="h-3.5 w-3.5" />
                <span>Home</span>
              </Link>
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => selectTab(t.id)}
                  aria-current={tab === t.id ? "page" : undefined}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                    tab === t.id ? "bg-slate-800 text-white" : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0d1117] px-2.5 py-1.5 font-mono text-xs">
              <Radio className={`h-3.5 w-3.5 ${overview?.online ? "text-emerald-400" : "text-rose-400"}`} />
              <span className="text-slate-300">
                {overview?.online ? `SLOT ${overview.slot.toLocaleString()}` : "RPC OFFLINE"}
              </span>
            </div>

            {overview?.online && accountReady && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0d1117] px-3 py-1.5 font-mono text-xs">
                {overview.walletMode === "wallet" ? (
                  <Wallet className="h-3.5 w-3.5 text-sky-300" />
                ) : (
                  <KeyRound className="h-3.5 w-3.5 text-amber-300" />
                )}
                <span className="text-slate-400">
                  {overview.walletMode === "wallet" ? "Wallet" : "Demo"}
                </span>
                <span className="font-bold text-emerald-300 tabular-nums">
                  {formatUsd(overview.walletUsdc)}
                </span>
                <span className="text-slate-500 tabular-nums">
                  {overview.walletSol.toFixed(overview.walletSol < 10 ? 2 : 0)} SOL
                </span>
                <button
                  type="button"
                  disabled={faucetLoading}
                  onClick={handleFaucet}
                  title="Mint $5,000 test USDC (and SOL if low) to this account"
                  className="ml-1 inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  <Coins className="h-3 w-3" />
                  {faucetLoading ? "Minting…" : "+$5k"}
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleRefresh}
              aria-label="Refresh"
              className="rounded-lg border border-slate-800 bg-[#0d1117] p-2 text-slate-400 hover:text-white"
            >
              <RefreshCw className={`h-4 w-4 ${loading || refreshing ? "animate-spin" : ""}`} />
            </button>

            <WalletMultiButton />
          </div>
        </div>

        {overview?.online && (
          <div className="border-t border-slate-800/60 bg-[#0a0d12]">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-1.5 font-mono text-[11px] sm:px-6">
              {wallet ? (
                <span className="text-sky-200/90">
                  Trading from {walletName ?? "your wallet"} {shortAddress(wallet)} — you sign every trade
                  and LP action in your wallet.
                </span>
              ) : (
                <span className="text-amber-200/90">
                  Demo mode — trades are signed by a server-held localnet key (
                  {shortAddress(overview.demoTraderAddress)}). Connect a wallet to trade from your own
                  account.
                </span>
              )}
              {notice && (
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    notice.type === "ok" ? "text-emerald-300" : "text-rose-300"
                  }`}
                >
                  {notice.type === "ok" ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5" />
                  )}
                  {notice.text}
                </span>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {loading && !overview ? (
          <div className="rounded-xl border border-slate-800 bg-[#0d1117] p-12 text-center font-mono text-sm text-slate-400">
            Loading Wickless markets and positions from Solana…
          </div>
        ) : !overview?.online ? (
          <div className="space-y-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-200">
            <div className="font-semibold">
              Can&apos;t reach the Solana validator at {overview?.rpcUrl || "http://127.0.0.1:8899"}.
            </div>
            {overview?.error && <div className="font-mono text-xs text-rose-300/80">{overview.error}</div>}
            <div className="text-rose-100/80">
              From the repo root, start a validator with the Wickless program preloaded:{" "}
              <code className="rounded bg-black/30 px-1.5 py-0.5 font-mono text-xs">npm run localnet</code>
              , then refresh. The app seeds markets, LP pools and a demo account on first load.
            </div>
          </div>
        ) : !accountReady ? (
          <div className="rounded-xl border border-slate-800 bg-[#0d1117] p-12 text-center font-mono text-sm text-slate-400">
            Loading {wallet ? shortAddress(wallet) : "demo account"}…
          </div>
        ) : (
          <>
            {tab === "terminal" && (
              <PerpTerminalView
                key={initialSymbol ?? "default"}
                markets={overview.markets}
                positions={overview.positions}
                walletUsdc={overview.walletUsdc}
                online={overview.online}
                initialSymbol={initialSymbol}
                send={send}
                onRefresh={fetchOverview}
              />
            )}

            {tab === "lp" && (
              <LpVaultView
                markets={overview.markets}
                lpPositions={overview.lpPositions}
                walletUsdc={overview.walletUsdc}
                online={overview.online}
                send={send}
                onRefresh={fetchOverview}
              />
            )}

            {tab === "replay" && <WickReplayView online={overview.online} onRefresh={fetchOverview} />}
          </>
        )}
      </main>

      <footer className="border-t border-slate-800/80 py-4 text-center font-mono text-[11px] text-slate-500">
        Wickless • Program{" "}
        <span className="text-slate-400">
          {overview?.programId || "AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH"}
        </span>
        {overview?.rpcUrl && <span> • RPC {overview.rpcUrl}</span>}
      </footer>
    </div>
  );
}
