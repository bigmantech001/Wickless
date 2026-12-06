/** The visitor's network choice. Shared by server and browser code. */
export type NetworkChoice = "default" | "mainnet";

export const NETWORK_COOKIE = "wickless-net";
export const NETWORK_PARAM = "net";

export function parseNetworkChoice(value: string | null | undefined): NetworkChoice {
  return value === "mainnet" ? "mainnet" : "default";
}
