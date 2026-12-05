import type { Cluster } from "./market-specs";

/** Solana Explorer link for a transaction or account on the given cluster. */
export function explorerUrl(kind: "tx" | "address", id: string, cluster: Cluster, rpcUrl?: string): string {
  const base = `https://explorer.solana.com/${kind}/${id}`;
  if (cluster === "mainnet-beta") return base;
  if (cluster === "devnet") return `${base}?cluster=devnet`;
  return `${base}?cluster=custom&customUrl=${encodeURIComponent(rpcUrl ?? "http://127.0.0.1:8899")}`;
}

export function clusterLabel(cluster: Cluster): string {
  return cluster === "mainnet-beta" ? "Mainnet" : cluster === "devnet" ? "Devnet" : "Localnet";
}
