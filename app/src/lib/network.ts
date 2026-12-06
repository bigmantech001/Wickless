/**
 * Which Solana cluster a request runs against. Server only.
 *
 * A deployment has a default network (from SOLANA_RPC_URL / WICKLESS_CLUSTER) and, unless that
 * default already is mainnet, a second "mainnet" network the visitor can switch to. The choice
 * arrives per request (a `net` query parameter, else the `wickless-net` cookie) and is carried
 * through the call tree in AsyncLocalStorage, so nothing below the route has to pass it along.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { cookies } from "next/headers";
import type { Cluster } from "./market-specs";
import { NETWORK_COOKIE, NETWORK_PARAM, parseNetworkChoice, type NetworkChoice } from "./network-choice";

export interface Network {
  cluster: Cluster;
  rpcUrl: string;
  isLocal: boolean;
  /** False for a mainnet network with no MAINNET_RPC_URL: selectable, but nothing is read from it. */
  configured: boolean;
}

const LOCAL_RE = /\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0)(:|\/|$)/;

function defaultNetwork(): Network {
  const rpcUrl = process.env.SOLANA_RPC_URL || "http://127.0.0.1:8899";
  const isLocal = LOCAL_RE.test(rpcUrl);
  const explicit = process.env.WICKLESS_CLUSTER;
  const cluster: Cluster =
    explicit === "localnet" || explicit === "devnet" || explicit === "mainnet-beta"
      ? explicit
      : isLocal
        ? "localnet"
        : /mainnet/i.test(rpcUrl)
          ? "mainnet-beta"
          : "devnet";
  if (cluster === "mainnet-beta" && isLocal) throw new Error("WICKLESS_CLUSTER=mainnet-beta with a local RPC URL");
  return { cluster, rpcUrl, isLocal, configured: true };
}

export const DEFAULT_NETWORK: Network = defaultNetwork();

/** The switchable mainnet network. Null when the deployment's default already is mainnet. */
export const MAINNET_NETWORK: Network | null =
  DEFAULT_NETWORK.cluster === "mainnet-beta"
    ? null
    : {
        cluster: "mainnet-beta",
        rpcUrl: process.env.MAINNET_RPC_URL || "https://api.mainnet-beta.solana.com",
        isLocal: false,
        configured: Boolean(process.env.MAINNET_RPC_URL),
      };

const storage = new AsyncLocalStorage<Network>();

/** The network of the current request (the default outside any `runOnNetwork`). */
export function net(): Network {
  return storage.getStore() ?? DEFAULT_NETWORK;
}

export function runOnNetwork<T>(choice: NetworkChoice, fn: () => T): T {
  const network = choice === "mainnet" && MAINNET_NETWORK ? MAINNET_NETWORK : DEFAULT_NETWORK;
  return storage.run(network, fn);
}

function cookieValue(header: string | null): string | undefined {
  return header?.split(/;\s*/).find((c) => c.startsWith(`${NETWORK_COOKIE}=`))?.slice(NETWORK_COOKIE.length + 1);
}

/** `?net=` wins over the cookie, so a shared link opens on the network it was made on. */
export function networkFromRequest(req: Request): NetworkChoice {
  const param = new URL(req.url).searchParams.get(NETWORK_PARAM);
  return parseNetworkChoice(param ?? cookieValue(req.headers.get("cookie")));
}

/** For route handlers and pages without the Request at hand. */
export async function networkFromCookies(): Promise<NetworkChoice> {
  return parseNetworkChoice((await cookies()).get(NETWORK_COOKIE)?.value);
}

/** An RPC URL that is safe to show: provider keys in the query string are dropped. */
export function publicRpcUrl(network: Network = net()): string {
  if (network.isLocal) return network.rpcUrl;
  try {
    return new URL(network.rpcUrl).origin;
  } catch {
    return "";
  }
}

/** Removes provider keys from text that may quote an RPC URL (error messages). */
export function redactKeys(text: string): string {
  return text.replace(/([?&](?:api[-_]?key|token)=)[^&\s"']+/gi, "$1…");
}
