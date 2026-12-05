// Market definitions per cluster. Pure data: shared by the app server and the admin/keeper
// scripts (scripts/*.ts import this file directly).

export type Cluster = "localnet" | "devnet" | "mainnet-beta";

export interface PythFeed {
  /** Pyth price feed id (hex, no 0x). */
  feedId: string;
  /** Sponsored price feed account (push oracle, shard 0). Same address on mainnet and devnet. */
  account: string;
}

export const PYTH_FEEDS: Record<string, PythFeed> = {
  SOL: {
    feedId: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
    account: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE",
  },
  BTC: {
    feedId: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
    account: "4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo",
  },
  JUP: {
    feedId: "0a0408d619e9380abad35060f9192039ed5042fa6f82301d0e48bb52be830996",
    account: "7dbob1psH1iZBS7qPsm3Kwbf5DzSXK8Jyg31CTgTnxH5",
  },
};

/** Mainnet USDC. */
export const MAINNET_USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

export interface MarketSpec {
  symbol: string;
  base: keyof typeof PYTH_FEEDS;
  oracle: "pyth" | "manual";
  /** Starting price for manual markets. */
  initialPrice?: number;
  rebalanceFeeBps: number;
  takerFeeBps: number;
  maxLeverage: number;
  /** LP capital that must back the larger side's full-size notional, in bps. */
  minLpReserveBps: number;
  /** USD caps; 0 = no limit. */
  maxPositionUsd: number;
  maxOpenInterestUsd: number;
  maxLpUsd: number;
  maxPriceAgeSecs: number;
  maxConfBps: number;
  /** Admin seed LP capital in USD (1 USD of it is locked as dead shares). */
  seedLpUsd: number;
}

const DEMO_DEFAULTS = {
  rebalanceFeeBps: 15,
  takerFeeBps: 5,
  minLpReserveBps: 2_000,
  maxPositionUsd: 0,
  maxOpenInterestUsd: 0,
  maxLpUsd: 0,
  maxPriceAgeSecs: 120,
  maxConfBps: 200,
};

/** Guarded launch: small caps, 50% reserve (open interest <= 2x LP capital), 10 bps taker fee. */
const MAINNET_DEFAULTS = {
  rebalanceFeeBps: 15,
  takerFeeBps: 10,
  minLpReserveBps: 5_000,
  maxPriceAgeSecs: 60,
  maxConfBps: 100,
  seedLpUsd: 1_000,
};

export const MARKET_SPECS: Record<Cluster, MarketSpec[]> = {
  // Manual prices so the demo can move them; a Pyth fixture is also loaded for tests.
  localnet: [
    { symbol: "SOL-PERP", base: "SOL", oracle: "manual", initialPrice: 68, maxLeverage: 15, seedLpUsd: 120_000, ...DEMO_DEFAULTS },
    { symbol: "BTC-PERP", base: "BTC", oracle: "manual", initialPrice: 52_000, maxLeverage: 20, seedLpUsd: 250_000, ...DEMO_DEFAULTS, rebalanceFeeBps: 10 },
    { symbol: "JUP-PERP", base: "JUP", oracle: "manual", initialPrice: 0.23, maxLeverage: 10, seedLpUsd: 60_000, ...DEMO_DEFAULTS, rebalanceFeeBps: 20 },
  ],
  // Live Pyth prices with a test USDC mint.
  devnet: [
    { symbol: "SOL-PERP", base: "SOL", oracle: "pyth", maxLeverage: 15, seedLpUsd: 100_000, ...DEMO_DEFAULTS },
    { symbol: "BTC-PERP", base: "BTC", oracle: "pyth", maxLeverage: 20, seedLpUsd: 100_000, ...DEMO_DEFAULTS, rebalanceFeeBps: 10 },
    { symbol: "JUP-PERP", base: "JUP", oracle: "pyth", maxLeverage: 10, seedLpUsd: 50_000, ...DEMO_DEFAULTS, rebalanceFeeBps: 20 },
  ],
  "mainnet-beta": [
    { symbol: "SOL-PERP", base: "SOL", oracle: "pyth", maxLeverage: 10, maxPositionUsd: 5_000, maxOpenInterestUsd: 50_000, maxLpUsd: 250_000, ...MAINNET_DEFAULTS },
    { symbol: "BTC-PERP", base: "BTC", oracle: "pyth", maxLeverage: 10, maxPositionUsd: 5_000, maxOpenInterestUsd: 50_000, maxLpUsd: 250_000, ...MAINNET_DEFAULTS },
    { symbol: "JUP-PERP", base: "JUP", oracle: "pyth", maxLeverage: 5, maxPositionUsd: 2_000, maxOpenInterestUsd: 20_000, maxLpUsd: 100_000, ...MAINNET_DEFAULTS, rebalanceFeeBps: 20 },
  ],
};

/** Isolated manual market used by the wick replay (localnet/devnet manual-oracle builds). */
export const REPLAY_MARKET = "WICK-DEMO";

export function marketSpec(cluster: Cluster, symbol: string): MarketSpec | undefined {
  return MARKET_SPECS[cluster].find((m) => m.symbol === symbol);
}
