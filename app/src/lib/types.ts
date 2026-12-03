export type WalletMode = "demo" | "wallet";

export interface PerpMarketView {
  address: string;
  symbol: string;
  markPrice: number;
  lastUpdateTs: number;
  totalLpCollateral: number;
  totalLongQty: number;
  totalShortQty: number;
  totalPositions: number;
  rebalanceCount: number;
  wickSavesCount: number;
  rebalanceFeeBps: number;
  maxLeverage: number;
  /** USDC held by the market vault (LP capital plus open traders' collateral). */
  vaultUsdc: number;
  lpPoolInitialized: boolean;
  /** Outstanding LP shares (1 share = $1 at pool launch). */
  totalLpShares: number;
  /** USDC per LP share. */
  lpSharePrice: number;
  /** (long + short active qty) x mark. */
  openNotional: number;
  /** LP collateral that must stay in the vault: 20% of open notional. */
  lpReserveRequired: number;
  /** LP collateral withdrawable right now across all providers. */
  lpWithdrawable: number;
  /** Open notional as a percentage of LP collateral. */
  utilizationPct: number;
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
  /** liveEquity - collateral while open. */
  unrealizedPnl: number;
  /** Payout returned on close; null while open. */
  settledPayout: number | null;
  realizedPnl: number | null;
  maxBaseQty: number;
  activeBaseQty: number;
  /** Band weight w(P) at the current mark, 0–100. */
  currentWeightPct: number;
  /** Actual exposure: active / max size, 0–100 (below the band weight after losses). */
  exposurePct: number;
  minWeightPctSeen: number;
  entryPrice: number;
  lastMarkPrice: number;
  currentMarkPrice: number;
  bandLow: number;
  bandHigh: number;
  hardPerpLiqPrice: number;
  rebalanceFeesPaid: number;
  rebalanceTicks: number;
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
  rpcUrl: string;
  slot: number;
  programId: string;
  usdcMint: string | null;
  /** "wallet" when the overview is for a connected browser wallet, "demo" for the server-held trader key. */
  walletMode: WalletMode;
  walletAddress: string;
  walletUsdc: number;
  walletSol: number;
  demoTraderAddress: string;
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

/** Response of a trade/LP route: either executed by the demo signer or returned unsigned for a wallet. */
export type ActionResponse<T = object> = T & {
  ok: true;
  mode: WalletMode;
  computeUnits: number;
  /** Present once the transaction has landed. */
  signature?: string;
  /** Base64 unsigned transaction for the connected wallet to sign (wallet mode only). */
  transaction?: string;
};
