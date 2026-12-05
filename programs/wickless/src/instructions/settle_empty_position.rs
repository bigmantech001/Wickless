use anchor_lang::prelude::*;

use crate::constants::{MARKET_SEED, POSITION_SEED};
use crate::errors::WicklessError;
use crate::instructions::close_position::settle_position;
use crate::math::{apply_pnl, compute_mtm_pnl};
use crate::state::{BandPosition, PerpMarket, PositionClosed};

/// Permissionless: settles a position whose equity is gone, so its collateral reaches LP
/// capital instead of sitting in the book until the owner closes it. Pays nothing out.
#[derive(Accounts)]
pub struct SettleEmptyPosition<'info> {
    pub keeper: Signer<'info>,

    #[account(mut, seeds = [MARKET_SEED, market.symbol.as_bytes()], bump = market.bump)]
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

pub fn handler(ctx: Context<SettleEmptyPosition>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    let pos = &mut ctx.accounts.position;
    market.require_fresh_price(now)?;

    let pnl = compute_mtm_pnl(pos.active_base_qty, pos.last_mark_price, market.mark_price, pos.is_long)?;
    require!(apply_pnl(pos.equity, pnl) == 0, WicklessError::PositionNotEmpty);

    let s = settle_position(market, pos, now)?;
    emit!(PositionClosed {
        market: market.key(),
        position: pos.key(),
        owner: pos.owner,
        close_price: market.mark_price,
        final_payout: s.payout,
        fee_paid: s.fee,
        net_pnl: s.net_pnl,
    });
    Ok(())
}
