import type { Cluster } from "./market-specs";

export type { Cluster };

/** Who an action is for: the connected wallet, the server's demo trader, or nobody yet. */
export type WalletMode = "demo" | "wallet" | "none";

/** Server-side capabilities. All false on mainnet. */
export interface Features {
  /** Trade and provide liquidity without a wallet, signed by a server-held demo key. */
  demoTrading: boolean;
  /** Mint test USDC (and airdrop SOL) to an account. */
  faucet: boolean;
  /** Move manual-market prices and crank the keeper from the UI. */
  oracleControls: boolean;
  /** Run the scripted wick replay on an isolated manual market. */
  replay: boolean;
}

export interface ProtocolView {
  admin: string;
  collateralMint: string;
  paused: boolean;
  manualOracleEnabled: boolean;
}

export interface PerpMarketView {
  address: string;
  symbol: string;
  base: string;
  oracleSource: "pyth" | "manual";
  oracleAddress: string | null;
  /** Mark stored on-chain. */
  markPrice: number;
  /** Latest Pyth price, when it is newer than the stored mark. */
  oraclePrice: number | null;
  /** The price the next transaction will use (oracle if newer, else the stored mark). */
  price: number;
  priceUpdatedAt: number;
  priceAgeSecs: number;
  maxPriceAgeSecs: number;
  /** Pyth price older than the market allows: trades will fail until it refreshes. */
  priceStale: boolean;

  rebalanceFeeBps: number;
  takerFeeBps: number;
  maxLeverage: number;
  minLpReservePct: number;
  maxPositionNotional: number | null;
  maxOpenNotional: number | null;
  maxLpCollateral: number | null;
  paused: boolean;

  vaultUsdc: number;
  totalLpCollateral: number;
  totalLpShares: number;
  /** LP pool value at `price`, including open positions' PnL. */
  lpValue: number;
  lpSharePrice: number;
  longQty: number;
  shortQty: number;
  longNotional: number;
  shortNotional: number;
  /** Full-size (w = 100%) notional per side: what the book can re-lever back to. */
  longMaxNotional: number;
  shortMaxNotional: number;
  /** LP collateral that must stay in the pool. */
  lpReserveRequired: number;
  /** LP collateral that can leave right now across all providers. */
  lpWithdrawable: number;
  /** Reserve required as a share of LP collateral. */
  utilizationPct: number;
  /** Additional full-size notional the LP pool can back on the larger side. */
  openInterestCapacity: number;
  totalPositions: number;
  rebalanceCount: number;
  wickSavesCount: number;
  totalFeesCollected: number;
}

export interface BandPositionView {
  address: string;
  positionId: number;
  owner: string;
  market: string;
  symbol: string;
  isLong: boolean;
  collateralDeposited: number;
  storedEquity: number;
  liveEquity: number;
  unrealizedPnl: number;
  /** Payout returned on close; null while open. */
  settledPayout: number | null;
  realizedPnl: number | null;
  maxBaseQty: number;
  activeBaseQty: number;
  /** Band weight w(P) at the current price, 0–100. */
  currentWeightPct: number;
  /** Actual exposure: active / full size, 0–100. */
  exposurePct: number;
  minWeightPctSeen: number;
  entryPrice: number;
  lastMarkPrice: number;
  currentPrice: number;
  bandLow: number;
  bandHigh: number;
  hardPerpLiqPrice: number;
  rebalanceFeesPaid: number;
  takerFeesPaid: number;
  rebalanceTicks: number;
  openedAt: number;
  closedAt: number;
  isOpen: boolean;
}

export interface LpPositionView {
  address: string;
  market: string;
  symbol: string;
  shares: number;
  valueUsdc: number;
  totalDeposited: number;
  totalWithdrawn: number;
  /** value + withdrawn - deposited */
  pnlUsdc: number;
}

export interface WicklessOverview {
  online: boolean;
  error?: string;
  cluster: Cluster;
  /** The deployment's default network, and whether the visitor can switch to mainnet from it. */
  defaultCluster: Cluster;
  mainnetSwitch: boolean;
  /** Display-safe RPC URL: provider keys removed. */
  rpcUrl: string;
  slot: number;
  programId: string;
  protocol: ProtocolView | null;
  features: Features;
  usdcMint: string | null;
  walletMode: WalletMode;
  walletAddress: string | null;
  walletUsdc: number;
  walletSol: number;
  demoTraderAddress: string | null;
  markets: PerpMarketView[];
  positions: BandPositionView[];
  lpPositions: LpPositionView[];
}

export interface WickReplayTick {
  step: number;
  label: string;
  price: number;
  wicklessEquity: number;
  wicklessWeightPct: number;
  wicklessQty: number;
  hardPerpEquity: number;
  hardPerpLiquidated: boolean;
  rebalanceFee: number;
  txSig?: string;
}

export interface WickReplayResult {
  presetId: string;
  title: string;
  isLong: boolean;
  entryPrice: number;
  bandLow: number;
  bandHigh: number;
  hardLiqPrice: number;
  collateralUsdc: number;
  leverage: number;
  finalWicklessPayout: number;
  finalHardPerpEquity: number;
  wickSaved: boolean;
  ticks: WickReplayTick[];
}

/** Response of a trade/LP route: executed by the demo signer or returned unsigned for a wallet. */
export type ActionResponse<T = object> = T & {
  ok: true;
  mode: Exclude<WalletMode, "none">;
  computeUnits: number;
  /** Present once the transaction has landed. */
  signature?: string;
  /** Base64 unsigned transaction for the connected wallet to sign (wallet mode only). */
  transaction?: string;
};
