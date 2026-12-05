"use client";

import { useSyncExternalStore } from "react";

/** What the app is waiting on while a wallet transaction is in flight. */
export interface SigningState {
  stage: "sign" | "submit";
  action: string;
  wallet: string | null;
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
