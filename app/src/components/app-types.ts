import type { PerpMarketView, WicklessOverview } from "../lib/types";
import type { SendAction } from "./useWicklessActions";

export interface Toast {
  id: number;
  tone: "ok" | "error";
  title: string;
  detail?: string;
  signature?: string;
}

/** What every app view receives from the shell. */
export interface ViewProps {
  overview: WicklessOverview;
  market: PerpMarketView | null;
  selectMarket: (symbol: string) => void;
  send: SendAction;
  /** Opens the wallet modal. */
  connect: () => void;
  refresh: () => Promise<void>;
  notify: (toast: Omit<Toast, "id">) => void;
  /** Why the account can't send transactions right now (no wallet, risk notice pending), or null. */
  actionBlock: { reason: string; fix?: "connect" | "acknowledge" } | null;
}
