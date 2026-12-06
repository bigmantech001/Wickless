"use client";

import React, { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { clusterLabel } from "../lib/explorer";
import type { Cluster } from "../lib/market-specs";
import { NETWORK_COOKIE, parseNetworkChoice, type NetworkChoice } from "../lib/network-choice";
import { Button, cx } from "./ui";

const EVENT = "wickless-net-change";

function readChoice(): NetworkChoice {
  const entry = document.cookie.split("; ").find((c) => c.startsWith(`${NETWORK_COOKIE}=`));
  return parseNetworkChoice(entry?.slice(NETWORK_COOKIE.length + 1));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

/**
 * The visitor's network. Kept in a session cookie so the server sees it on every request and a
 * new browser session always starts on the default network.
 */
export function useNetworkChoice(): [NetworkChoice, (next: NetworkChoice) => void] {
  const choice = useSyncExternalStore(subscribe, readChoice, () => "default" as const);
  const set = useCallback((next: NetworkChoice) => {
    document.cookie = `${NETWORK_COOKIE}=${next}; path=/; samesite=lax`;
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return [choice, set];
}

/** Two-way network toggle for the app header. Picking mainnet asks first (see MainnetWarning). */
export function NetworkSwitch({
  defaultCluster,
  choice,
  online,
  onPick,
  className,
}: {
  defaultCluster: Cluster;
  choice: NetworkChoice;
  online: boolean;
  onPick: (next: NetworkChoice) => void;
  className?: string;
}) {
  const options: { id: NetworkChoice; label: string }[] = [
    { id: "default", label: clusterLabel(defaultCluster) },
    { id: "mainnet", label: "Mainnet" },
  ];
  return (
    <div role="group" aria-label="Network" className={cx("flex items-stretch", className)}>
      {options.map((o) => {
        const active = o.id === choice;
        const danger = o.id === "mainnet";
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={active}
            onClick={() => !active && onPick(o.id)}
            title={active ? `You are on ${o.label}` : `Switch to ${o.label}`}
            className={cx(
              "flex items-center gap-2 px-2.5 font-mono text-[11px] uppercase tracking-[0.08em] transition-colors",
              active
                ? danger
                  ? "bg-down/15 font-semibold text-down"
                  : "bg-band-soft font-semibold text-band"
                : "text-fg-3 hover:text-fg"
            )}
          >
            {active && (
              <span
                aria-hidden
                className={cx("h-1.5 w-1.5 rounded-full", !online ? "bg-fg-3" : danger ? "bg-down shadow-[0_0_8px_var(--color-down)]" : "bg-band shadow-[0_0_8px_var(--color-band)]")}
              />
            )}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const RISKS: [string, string][] = [
  ["Real money", "Collateral and LP deposits on mainnet are real USDC. Losses are permanent and nobody can reverse them."],
  ["Unaudited program", "Wickless has tests and guarded-launch limits, but no security audit. A bug could lose everything deposited."],
  ["A band is not a guarantee", "It shrinks a position through a wick. If price moves through the whole band, most of the collateral is gone."],
  ["No demo account", "The quick trade, faucet and wick replay stay on devnet. On mainnet your own wallet signs and pays for everything."],
];

/** The gate in front of mainnet: closing it any way other than the confirm button keeps the visitor where they are. */
export function MainnetWarning({
  stayLabel,
  onStay,
  onConfirm,
}: {
  stayLabel: string;
  onStay: () => void;
  onConfirm: () => void;
}) {
  const [agreed, setAgreed] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onStay();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStay]);

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-4" role="alertdialog" aria-modal="true" aria-labelledby="mainnet-warning-title">
      <button type="button" aria-label="Close and stay on the current network" onClick={onStay} className="absolute inset-0 bg-canvas/85 backdrop-blur-sm" />
      <div className="relative max-h-[100dvh] w-full max-w-[560px] overflow-y-auto border border-down/60 bg-surface shadow-[0_0_60px_rgba(255,90,95,0.18)]">
        <div className="flex items-center justify-between gap-3 border-b border-down/40 bg-down/10 px-5 py-3">
          <span className="flex items-center gap-2.5 font-mono text-[11.5px] font-semibold uppercase tracking-[0.14em] text-down">
            <WarningGlyph /> Mainnet · real funds
          </span>
          <button
            type="button"
            onClick={onStay}
            aria-label="Close"
            className="-mr-2 flex h-8 w-8 items-center justify-center text-[20px] leading-none text-fg-2 transition-colors hover:text-fg"
          >
            ×
          </button>
        </div>

        <div className="px-5 pb-5 pt-5 sm:px-6">
          <h2 id="mainnet-warning-title" className="text-[24px] font-extrabold leading-[1.1] tracking-[-0.02em] text-fg sm:text-[28px]">
            You are about to leave the test network.
          </h2>
          <p className="mt-3 text-[14px] leading-relaxed text-fg-2">
            On devnet the USDC is free test money and nothing has value. Mainnet is the opposite. Read this before you switch.
          </p>

          <ul className="mt-5 space-y-3.5">
            {RISKS.map(([k, text]) => (
              <li key={k} className="flex gap-3">
                <span aria-hidden className="mt-[7px] h-2 w-2 shrink-0 bg-down shadow-[0_0_8px_var(--color-down)]" />
                <p className="text-[13.5px] leading-relaxed text-fg-2">
                  <b className="font-semibold text-fg">{k}.</b> {text}
                </p>
              </li>
            ))}
          </ul>

          <label className="mt-6 flex cursor-pointer items-start gap-3 border border-line-strong bg-canvas/60 px-3.5 py-3 text-[13.5px] text-fg">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-[3px] h-4 w-4 shrink-0 accent-[var(--color-down)]" />
            <span>I understand that I can lose all the funds I deposit, and I am only using money I can afford to lose.</span>
          </label>

          <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <Button variant="short" disabled={!agreed} onClick={onConfirm}>
              Switch to mainnet
            </Button>
            <Button variant="primary" autoFocus onClick={onStay}>
              {stayLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function WarningGlyph() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden className="h-4 w-4">
      <path d="M8 1.5 15 14H1L8 1.5Z" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <rect x="7.3" y="6" width="1.4" height="4.2" fill="currentColor" />
      <rect x="7.3" y="11" width="1.4" height="1.4" fill="currentColor" />
    </svg>
  );
}
