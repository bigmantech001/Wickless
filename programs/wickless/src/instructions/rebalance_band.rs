use anchor_lang::prelude::*;

use crate::constants::{MARKET_SEED, POSITION_SEED};
use crate::errors::WicklessError;
use crate::instructions::open_band_position::adjust_market_oi;
use crate::math::{
    compute_band_target_qty, compute_band_weight_bps, compute_mtm_pnl, compute_rebalance_fee,
};
use crate::state::{BandPosition, BandRebalanced, PerpMarket};

/// Permissionless keeper instruction that continuously scales a position's active exposure
/// up or down across its [band_low, band_high] protection ramp as mark_price moves.
#[derive(Accounts)]
pub struct RebalanceBand<'info> {
    pub keeper: Signer<'info>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.symbol.as_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, PerpMarket>,

    #[account(
        mut,
        constraint = position.market == market.key(),
        constraint = position.is_open @ WicklessError::PositionClosed,
        seeds = [POSITION_SEED, market.key().as_ref(), position.owner.as_ref(), position.position_id.to_le_bytes().as_ref()],
        bump = position.bump,
    )]
    pub position: Account<'info, BandPosition>,
}

pub fn handler(ctx: Context<RebalanceBand>) -> Result<()> {
    let market = &mut ctx.accounts.market;
    let pos = &mut ctx.accounts.position;

    let mark_price = market.mark_price;
    require!(mark_price != pos.last_mark_price, WicklessError::RebalanceNotNeeded);

    let prev_weight_bps = compute_band_weight_bps(
        pos.last_mark_price,
        pos.band_low,
        pos.band_high,
        pos.is_long,
    )?;

    // 1. Settle MTM PnL since last mark update
    let pnl = compute_mtm_pnl(pos.active_base_qty, pos.last_mark_price, mark_price, pos.is_long)?;
    let updated_equity = ((pos.equity as i128) + (pnl as i128)).max(0) as u64;

    // 2. Compute new continuous soft-band weight and target base qty
    // Never re-lever past what the band can protect on current equity.
    let prev_qty = pos.active_base_qty;
    let (new_weight_bps, new_qty) = compute_band_target_qty(
        pos.max_base_qty,
        updated_equity,
        mark_price,
        pos.band_low,
        pos.band_high,
        pos.is_long,
        market.max_leverage_bps,
    )?;

    // 3. Collect small band-rebalancing spread (0 liquidation penalty)
    let fee = compute_rebalance_fee(prev_qty, new_qty, mark_price, market.rebalance_fee_bps)?;
    let equity_after = updated_equity.saturating_sub(fee);

    adjust_market_oi(market, pos.is_long, prev_qty, new_qty);
    market.rebalance_count = market
        .rebalance_count
        .checked_add(1)
        .ok_or(WicklessError::MathOverflow)?;

    let wick_saved = pos.min_weight_bps_seen < 8_000 && prev_weight_bps < 10_000 && new_weight_bps == 10_000;
    if wick_saved {
        market.wick_saves_count = market
            .wick_saves_count
            .checked_add(1)
            .ok_or(WicklessError::MathOverflow)?;
    }

    pos.equity = equity_after;
    pos.active_base_qty = new_qty;
    pos.last_mark_price = mark_price;
    pos.min_weight_bps_seen = pos.min_weight_bps_seen.min(new_weight_bps);
    pos.rebalance_fees_paid = pos.rebalance_fees_paid.saturating_add(fee);
    pos.rebalance_ticks = pos.rebalance_ticks.saturating_add(1);

    emit!(BandRebalanced {
        market: market.key(),
        position: pos.key(),
        mark_price,
        prev_base_qty: prev_qty,
        new_base_qty: new_qty,
        new_weight_bps,
        equity_after,
        fee_paid: fee,
        wick_saved,
    });

    Ok(())
}
