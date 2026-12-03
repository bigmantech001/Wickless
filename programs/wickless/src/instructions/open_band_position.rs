use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::{MARKET_SEED, POSITION_SEED};
use crate::errors::WicklessError;
use crate::math::{compute_band_weight_bps, compute_target_qty, validate_band_solvency};
use crate::state::{BandPosition, PerpMarket, PositionOpened};

#[derive(Accounts)]
#[instruction(position_id: u64)]
pub struct OpenBandPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.symbol.as_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, PerpMarket>,

    #[account(mut, constraint = vault.key() == market.vault)]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = owner_collateral.mint == market.collateral_mint,
        constraint = owner_collateral.owner == owner.key(),
    )]
    pub owner_collateral: Account<'info, TokenAccount>,

    #[account(
        init,
        payer = owner,
        space = 8 + BandPosition::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), owner.key().as_ref(), position_id.to_le_bytes().as_ref()],
        bump,
    )]
    pub position: Account<'info, BandPosition>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

pub fn adjust_market_oi(market: &mut PerpMarket, is_long: bool, old_qty: u64, new_qty: u64) {
    if is_long {
        market.total_long_qty = market.total_long_qty.saturating_sub(old_qty).saturating_add(new_qty);
    } else {
        market.total_short_qty = market.total_short_qty.saturating_sub(old_qty).saturating_add(new_qty);
    }
}

pub fn handler(
    ctx: Context<OpenBandPosition>,
    position_id: u64,
    collateral_usdc: u64,
    max_base_qty: u64,
    is_long: bool,
    band_low: u64,
    band_high: u64,
) -> Result<()> {
    let market = &mut ctx.accounts.market;
    let mark_price = market.mark_price;

    validate_band_solvency(
        collateral_usdc,
        max_base_qty,
        mark_price,
        band_low,
        band_high,
        is_long,
        market.rebalance_fee_bps,
        market.max_leverage_bps,
    )?;

    let weight_bps = compute_band_weight_bps(mark_price, band_low, band_high, is_long)?;
    let active_qty = compute_target_qty(
        max_base_qty,
        weight_bps,
        collateral_usdc,
        mark_price,
        market.max_leverage_bps,
    )?;

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.owner_collateral.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.owner.to_account_info(),
            },
        ),
        collateral_usdc,
    )?;

    adjust_market_oi(market, is_long, 0, active_qty);
    market.total_positions = market
        .total_positions
        .checked_add(1)
        .ok_or(WicklessError::MathOverflow)?;

    let pos = &mut ctx.accounts.position;
    pos.position_id = position_id;
    pos.owner = ctx.accounts.owner.key();
    pos.market = market.key();
    pos.is_long = is_long;
    pos.collateral_deposited = collateral_usdc;
    pos.equity = collateral_usdc;
    pos.max_base_qty = max_base_qty;
    pos.active_base_qty = active_qty;
    pos.entry_price = mark_price;
    pos.last_mark_price = mark_price;
    pos.band_low = band_low;
    pos.band_high = band_high;
    pos.min_weight_bps_seen = weight_bps;
    pos.rebalance_fees_paid = 0;
    pos.rebalance_ticks = 0;
    pos.is_open = true;
    pos.bump = ctx.bumps.position;

    emit!(PositionOpened {
        market: market.key(),
        position: pos.key(),
        owner: pos.owner,
        is_long,
        collateral_deposited: collateral_usdc,
        max_base_qty,
        entry_price: mark_price,
        band_low,
        band_high,
    });

    Ok(())
}
