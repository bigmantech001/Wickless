use anchor_lang::prelude::*;

#[error_code]
pub enum WicklessError {
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Symbol exceeds maximum length")]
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
    #[msg("Insufficient LP vault liquidity for payout")]
    InsufficientVaultLiquidity,
    #[msg("No rebalance needed at current price")]
    RebalanceNotNeeded,
    #[msg("Not enough LP shares")]
    InsufficientShares,
    #[msg("Withdrawal would leave the LP vault below its open-interest reserve")]
    LpReserveBreached,
    #[msg("LP pool has outstanding shares but no collateral")]
    LpPoolInsolvent,
}
