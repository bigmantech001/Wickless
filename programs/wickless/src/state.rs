use anchor_lang::prelude::*;

use crate::errors::WicklessError;
use crate::math::{compute_lp_value, settled_notional};

/// Protocol-wide settings. Created once by the program's upgrade authority.
#[account]
#[derive(InitSpace)]
pub struct ProtocolConfig {
    /// Creates markets, tunes their risk parameters and pauses new risk.
    pub admin: Pubkey,
    /// The only token every market may use as collateral (USDC on mainnet).
    pub collateral_mint: Pubkey,
    /// Blocks opening positions and LP deposits everywhere. Closing, rebalancing and LP
    /// withdrawals always stay available.
    pub paused: bool,
    /// True when this binary was built with the `manual-oracle` feature. Never true on mainnet;
    /// kept on-chain so anyone can check which build is deployed.
    pub manual_oracle_enabled: bool,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum OracleSource {
    /// Admin-set price. Only available in `manual-oracle` builds (localnet / devnet demos).
    Manual,
    /// Pyth pull-oracle `PriceUpdateV2` account, synced permissionlessly with `sync_price`.
    Pyth,
}

#[account]
#[derive(InitSpace)]
pub struct PerpMarket {
    pub collateral_mint: Pubkey,
    pub vault: Pubkey,
    #[max_len(16)]
    pub symbol: String,

    // --- Oracle ---
    pub oracle_source: OracleSource,
    /// Pyth price account (Pubkey::default() for manual markets).
    pub oracle: Pubkey,
    pub pyth_feed_id: [u8; 32],
    /// Trades, rebalances and LP actions need a mark price at most this old (Pyth markets).
    pub max_price_age_secs: u32,
    /// Pyth updates whose confidence exceeds this share of the price are ignored.
    pub max_conf_bps: u16,
    /// Mark price in 6-decimal USD (e.g. $200.00 = 200_000_000).
    pub mark_price: u64,
    /// Publish time of `mark_price` (Pyth) or when the admin set it (manual).
    pub last_update_ts: i64,

    // --- Risk parameters ---
    /// Fee in bps on notional traded when the keeper resizes a position along its band.
    pub rebalance_fee_bps: u16,
    /// Fee in bps on notional when opening and closing.
    pub taker_fee_bps: u16,
    /// Max leverage in bps (e.g. 150_000 = 15x).
    pub max_leverage_bps: u32,
    /// LP capital that must back open interest: realized LP collateral must stay at least this
    /// share of the larger side's full-size notional, for new positions and for withdrawals.
    pub min_lp_reserve_bps: u16,
    /// 0 = no limit.
    pub max_position_notional: u64,
    /// Cap on the larger side's full-size notional. 0 = no limit.
    pub max_open_notional: u64,
    /// Cap on realized LP collateral accepted by deposits. 0 = no limit.
    pub max_lp_collateral: u64,
    /// Blocks new positions and deposits on this market.
    pub paused: bool,

    // --- LP pool ---
    /// LP cash: seed + deposits + settled trader losses and fees - settled profits - withdrawals.
    pub total_lp_collateral: u64,
    pub total_lp_shares: u64,

    // --- Open book aggregates ---
    pub total_open_collateral: u64,
    /// Sum of open positions' last-settled equity.
    pub total_open_equity: u64,
    pub total_long_qty: u64,
    pub total_short_qty: u64,
    /// Sum of open positions' full (w = 100%) size; what the book can grow back to.
    pub total_long_max_qty: u64,
    pub total_short_max_qty: u64,
    /// Sum of active_qty * last_mark_price per side, so PnL accrued since each position's last
    /// settlement can be valued at the current mark without iterating positions.
    pub long_settled_notional: u64,
    pub short_settled_notional: u64,

    // --- Stats ---
    pub total_positions: u64,
    pub rebalance_count: u64,
    pub wick_saves_count: u64,
    pub total_fees_collected: u64,
    pub bump: u8,
}

impl PerpMarket {
    pub fn require_fresh_price(&self, now: i64) -> Result<()> {
        if self.oracle_source == OracleSource::Manual {
            return Ok(());
        }
        let age = now.saturating_sub(self.last_update_ts);
        require!(
            age <= self.max_price_age_secs as i64,
            WicklessError::StalePrice
        );
        Ok(())
    }

    /// LP pool value at the current mark (see `compute_lp_value`).
    pub fn lp_value(&self) -> Result<u64> {
        compute_lp_value(
            self.total_lp_collateral,
            self.total_open_collateral,
            self.total_open_equity,
            self.total_long_qty,
            self.total_short_qty,
            self.long_settled_notional,
            self.short_settled_notional,
            self.mark_price,
        )
    }

    pub fn require_accepting_risk(&self, config: &ProtocolConfig) -> Result<()> {
        require!(!config.paused, WicklessError::ProtocolPaused);
        require!(!self.paused, WicklessError::MarketPaused);
        Ok(())
    }

    /// Adds a position's size to the book aggregates at `mark`.
    pub fn track_size(&mut self, is_long: bool, qty: u64, max_qty: u64, mark: u64) -> Result<()> {
        let settled = settled_notional(qty, mark)?;
        let (q, mq, sn) = if is_long {
            (&mut self.total_long_qty, &mut self.total_long_max_qty, &mut self.long_settled_notional)
        } else {
            (&mut self.total_short_qty, &mut self.total_short_max_qty, &mut self.short_settled_notional)
        };
        *q = q.checked_add(qty).ok_or(WicklessError::MathOverflow)?;
        *mq = mq.checked_add(max_qty).ok_or(WicklessError::MathOverflow)?;
        *sn = sn.checked_add(settled).ok_or(WicklessError::MathOverflow)?;
        Ok(())
    }

    /// Removes exactly what `track_size` added for the same (qty, max_qty, mark).
    pub fn untrack_size(&mut self, is_long: bool, qty: u64, max_qty: u64, mark: u64) -> Result<()> {
        let settled = settled_notional(qty, mark)?;
        let (q, mq, sn) = if is_long {
            (&mut self.total_long_qty, &mut self.total_long_max_qty, &mut self.long_settled_notional)
        } else {
            (&mut self.total_short_qty, &mut self.total_short_max_qty, &mut self.short_settled_notional)
        };
        *q = q.checked_sub(qty).ok_or(WicklessError::MathOverflow)?;
        *mq = mq.checked_sub(max_qty).ok_or(WicklessError::MathOverflow)?;
        *sn = sn.checked_sub(settled).ok_or(WicklessError::MathOverflow)?;
        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct BandPosition {
    pub position_id: u64,
    pub owner: Pubkey,
    pub market: Pubkey,
    pub is_long: bool,
    pub collateral_deposited: u64,
    /// Equity at the last settlement while open; the final payout once closed.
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
    pub taker_fees_paid: u64,
    pub rebalance_ticks: u32,
    pub opened_at: i64,
    pub closed_at: i64,
    pub is_open: bool,
    pub bump: u8,
}

/// One provider's claim on a market's LP pool, priced at LP value / total shares.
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
pub struct ConfigUpdated {
    pub admin: Pubkey,
    pub paused: bool,
}

#[event]
pub struct MarketUpdated {
    pub market: Pubkey,
    pub symbol: String,
    pub rebalance_fee_bps: u16,
    pub taker_fee_bps: u16,
    pub max_leverage_bps: u32,
    pub min_lp_reserve_bps: u16,
    pub max_position_notional: u64,
    pub max_open_notional: u64,
    pub max_lp_collateral: u64,
    pub max_price_age_secs: u32,
    pub max_conf_bps: u16,
    pub paused: bool,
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
    pub fee_paid: u64,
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
    pub fee_paid: u64,
    pub net_pnl: i64,
}
