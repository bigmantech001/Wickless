use anchor_lang::prelude::*;

#[account]
#[derive(InitSpace)]
pub struct PerpMarket {
    pub authority: Pubkey,
    pub collateral_mint: Pubkey,
    pub vault: Pubkey,
    #[max_len(16)]
    pub symbol: String,
    /// Mark price in 6-decimal USD (e.g. $200.00 = 200_000_000).
    pub mark_price: u64,
    pub last_update_ts: i64,
    pub total_lp_collateral: u64,
    pub total_long_qty: u64,
    pub total_short_qty: u64,
    pub total_positions: u64,
    pub rebalance_count: u64,
    pub wick_saves_count: u64,
    /// Rebalance spread fee in bps paid on delta notional during band scaling.
    pub rebalance_fee_bps: u16,
    /// Max leverage in bps (e.g. 150_000 = 15x).
    pub max_leverage_bps: u32,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct BandPosition {
    pub position_id: u64,
    pub owner: Pubkey,
    pub market: Pubkey,
    pub is_long: bool,
    pub collateral_deposited: u64,
    /// Live equity while open; the final settled payout once closed.
    pub equity: u64,
    /// Target full base qty when mark price is outside protection band (w = 100%).
    pub max_base_qty: u64,
    /// Current active base qty after soft-band scaling.
    pub active_base_qty: u64,
    pub entry_price: u64,
    pub last_mark_price: u64,
    pub band_low: u64,
    pub band_high: u64,
    /// Deepest exposure weight dipped to inside soft band (0..=10_000 bps).
    pub min_weight_bps_seen: u16,
    pub rebalance_fees_paid: u64,
    pub rebalance_ticks: u32,
    pub is_open: bool,
    pub bump: u8,
}

/// Share ledger for a market's LP vault. Kept in its own PDA so `PerpMarket`'s layout is unchanged.
#[account]
#[derive(InitSpace)]
pub struct LpPool {
    pub market: Pubkey,
    pub total_shares: u64,
    pub bump: u8,
}

/// One provider's claim on a market's LP vault, priced at `total_lp_collateral / total_shares`.
#[account]
#[derive(InitSpace)]
pub struct LpPosition {
    pub provider: Pubkey,
    pub market: Pubkey,
    pub shares: u64,
    pub total_deposited: u64,
    pub total_withdrawn: u64,
    pub bump: u8,
}

#[event]
pub struct LpDeposited {
    pub market: Pubkey,
    pub provider: Pubkey,
    pub amount_usdc: u64,
    pub shares_minted: u64,
    pub total_shares: u64,
    pub total_lp_collateral: u64,
}

#[event]
pub struct LpWithdrawn {
    pub market: Pubkey,
    pub provider: Pubkey,
    pub amount_usdc: u64,
    pub shares_burned: u64,
    pub total_shares: u64,
    pub total_lp_collateral: u64,
}

#[event]
pub struct PositionOpened {
    pub market: Pubkey,
    pub position: Pubkey,
    pub owner: Pubkey,
    pub is_long: bool,
    pub collateral_deposited: u64,
    pub max_base_qty: u64,
    pub entry_price: u64,
    pub band_low: u64,
    pub band_high: u64,
}

#[event]
pub struct BandRebalanced {
    pub market: Pubkey,
    pub position: Pubkey,
    pub mark_price: u64,
    pub prev_base_qty: u64,
    pub new_base_qty: u64,
    pub new_weight_bps: u16,
    pub equity_after: u64,
    pub fee_paid: u64,
    pub wick_saved: bool,
}

#[event]
pub struct PositionClosed {
    pub market: Pubkey,
    pub position: Pubkey,
    pub owner: Pubkey,
    pub close_price: u64,
    pub final_payout: u64,
    pub net_pnl: i64,
}
