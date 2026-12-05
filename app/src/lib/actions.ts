import { NextResponse } from "next/server";
import type { Cluster } from "./market-specs";

/** Solana Actions (Blinks) response helpers: CORS and the version/chain headers clients check. */

const CHAIN_IDS: Partial<Record<Cluster, string>> = {
  devnet: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
  "mainnet-beta": "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp",
};

export function actionHeaders(cluster: Cluster): Record<string, string> {
  const h: Record<string, string> = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,PUT,OPTIONS",
    "Access-Control-Allow-Headers":
      "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
    "Access-Control-Expose-Headers": "X-Action-Version, X-Blockchain-Ids",
    "X-Action-Version": "2.4",
  };
  const chain = CHAIN_IDS[cluster];
  if (chain) h["X-Blockchain-Ids"] = chain;
  return h;
}

export function actionJson(cluster: Cluster, body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: actionHeaders(cluster) });
}
