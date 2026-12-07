"use client";

import { useSyncExternalStore } from "react";

/** What the app is waiting on while a wallet transaction is in flight. */
export interface SigningState {
  stage: "sign" | "submit";
  action: string;
  wallet: string | null;
  /** Cluster the transaction is for, so the overlay can say which network the wallet must be on. */
  cluster: string | null;
}

// The cluster the app is showing. Set by the terminal once the overview loads.
let cluster: string | null = null;
export function setSigningCluster(next: string | null) {
  cluster = next;
}
export function signingCluster(): string | null {
  return cluster;
}

/** How wallets name a cluster ("Devnet", "Mainnet"); null for clusters wallets have no setting for. */
export function walletNetworkName(c: string | null): string | null {
  if (c === "devnet") return "Devnet";
  if (c === "mainnet-beta") return "Mainnet";
  if (c === "testnet") return "Testnet";
  return null;
}

let state: SigningState | null = null;
const listeners = new Set<() => void>();

export function setSigning(next: SigningState | null) {
  state = next;
  listeners.forEach((l) => l());
}

export function useSigning(): SigningState | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => null
  );
}

const ACTIONS: Record<string, string> = {
  "/api/open": "Open band position",
  "/api/close": "Close position",
  "/api/lp": "Liquidity transaction",
};

export function describeAction(path: string): string {
  return ACTIONS[path] ?? "Wickless transaction";
}
