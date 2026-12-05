use anchor_lang::prelude::*;

#[error_code]
pub enum WicklessError {
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Symbol must be 1-16 bytes")]
    SymbolTooLong,
    #[msg("Invalid oracle or mark price")]
    InvalidPrice,
    #[msg("Band bounds invalid for position direction")]
    InvalidBandBounds,
    #[msg("Band worst-case crash loss exceeds 92% collateral buffer — tighten band or reduce leverage")]
    BandSolvencyExceeded,
    #[msg("Leverage exceeds market maximum")]
    MaxLeverageExceeded,
    #[msg("Position is already closed")]
    PositionClosed,
    #[msg("Unauthorized caller")]
    Unauthorized,
    #[msg("Insufficient vault liquidity for payout")]
    InsufficientVaultLiquidity,
    #[msg("No rebalance needed at current price")]
    RebalanceNotNeeded,
    #[msg("Not enough LP shares")]
    InsufficientShares,
    #[msg("Withdrawal would leave LP capital below the open-interest reserve")]
    LpReserveBreached,
    #[msg("LP pool has outstanding shares but no value")]
    LpPoolInsolvent,
    #[msg("Protocol is paused for new positions and deposits")]
    ProtocolPaused,
    #[msg("Market is paused for new positions and deposits")]
    MarketPaused,
    #[msg("Oracle price is too old; refresh it before trading")]
    StalePrice,
    #[msg("Oracle account does not match this market")]
    OracleMismatch,
    #[msg("Oracle account data is invalid")]
    OracleInvalid,
    #[msg("Oracle update is not fully verified")]
    OracleNotVerified,
    #[msg("Oracle confidence interval is too wide")]
    OracleConfidenceTooWide,
    #[msg("This build does not allow admin-set prices")]
    ManualOracleDisabled,
    #[msg("Market parameters are out of bounds")]
    InvalidMarketParams,
    #[msg("Collateral mint must be the protocol's 6-decimal collateral token")]
    InvalidCollateralMint,
    #[msg("Position exceeds the market's maximum size")]
    PositionTooLarge,
    #[msg("Not enough LP capital to back this much open interest")]
    OpenInterestCapExceeded,
    #[msg("Deposit would exceed the LP vault cap")]
    LpCapExceeded,
    #[msg("Mark price moved past your price limit")]
    PriceLimitExceeded,
    #[msg("Result is below your minimum")]
    SlippageExceeded,
    #[msg("Band is narrower than the 0.5% minimum width")]
    BandTooNarrow,
    #[msg("Position still has equity; only its owner can close it")]
    PositionNotEmpty,
}
