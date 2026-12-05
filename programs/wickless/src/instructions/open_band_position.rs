use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::{CONFIG_SEED, MARKET_SEED, POSITION_SEED};
use crate::errors::WicklessError;
use crate::math::{
    compute_band_target_qty, compute_fee, compute_lp_reserve_requirement, notional,
    validate_band_solvency, validate_band_width,
};
use crate::state::{BandPosition, PerpMarket, PositionOpened, ProtocolConfig};

#[derive(Accounts)]
#[instruction(position_id: u64)]
pub struct OpenBandPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,

    #[account(mut, seeds = [MARKET_SEED, market.symbol.as_bytes()], bump = market.bump)]
    pub market: Box<Account<'info, PerpMarket>>,

    #[account(mut, address = market.vault)]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut, token::mint = market.collateral_mint, token::authority = owner)]
    pub owner_collateral: Box<Account<'info, TokenAccount>>,

    #[account(
        init,
        payer = owner,
        space = 8 + BandPosition::INIT_SPACE,
        seeds = [POSITION_SEED, market.key().as_ref(), owner.key().as_ref(), position_id.to_le_bytes().as_ref()],
        bump,
    )]
    pub position: Box<Account<'info, BandPosition>>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

#[allow(clippy::too_many_arguments)]
pub fn handler(
    ctx: Context<OpenBandPosition>,
    position_id: u64,
    collateral_usdc: u64,
    max_base_qty: u64,
    is_long: bool,
    band_low: u64,
    band_high: u64,
    price_limit: u64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    market.require_accepting_risk(&ctx.accounts.config)?;
    market.require_fresh_price(now)?;
    let mark_price = market.mark_price;

    // Slippage guard: longs never enter above `price_limit`, shorts never below it.
    if price_limit > 0 {
        let ok = if is_long { mark_price <= price_limit } else { mark_price >= price_limit };
        require!(ok, WicklessError::PriceLimitExceeded);
    }

    validate_band_width(band_low, band_high, mark_price)?;
    // Budget the open and close taker fees inside the 92% worst-case envelope too.
    let fee_budget_bps = market
        .rebalance_fee_bps
        .checked_add(market.taker_fee_bps.checked_mul(2).ok_or(WicklessError::MathOverflow)?)
        .ok_or(WicklessError::MathOverflow)?;
    validate_band_solvency(
        collateral_usdc,
        max_base_qty,
        mark_price,
        band_low,
        band_high,
        is_long,
        fee_budget_bps,
        market.max_leverage_bps,
    )?;

    let full_notional = notional(max_base_qty, mark_price)?;
    if market.max_position_notional > 0 {
        require!(
            full_notional <= market.max_position_notional as u128,
            WicklessError::PositionTooLarge
        );
    }

    // Taker fee on the size actually opened, then size from the equity left after it.
    let (_, gross_qty) = compute_band_target_qty(
        max_base_qty, collateral_usdc, mark_price, band_low, band_high, is_long, market.max_leverage_bps,
    )?;
    let open_fee = compute_fee(gross_qty, mark_price, market.taker_fee_bps)?;
    let equity = collateral_usdc
        .checked_sub(open_fee)
        .ok_or(WicklessError::ZeroAmount)?;
    let (weight_bps, active_qty) = compute_band_target_qty(
        max_base_qty, equity, mark_price, band_low, band_high, is_long, market.max_leverage_bps,
    )?;

    market.track_size(is_long, active_qty, max_base_qty, mark_price)?;

    // Open-interest limits on full size: what the book can re-lever back to.
    let reserve = compute_lp_reserve_requirement(
        market.total_long_max_qty,
        market.total_short_max_qty,
        mark_price,
        market.min_lp_reserve_bps,
    )?;
    require!(reserve <= market.total_lp_collateral, WicklessError::OpenInterestCapExceeded);
    if market.max_open_notional > 0 {
        let side = notional(market.total_long_max_qty.max(market.total_short_max_qty), mark_price)?;
        require!(
            side <= market.max_open_notional as u128,
            WicklessError::OpenInterestCapExceeded
        );
    }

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

    market.total_open_collateral = market
        .total_open_collateral
        .checked_add(collateral_usdc)
        .ok_or(WicklessError::MathOverflow)?;
    market.total_open_equity = market
        .total_open_equity
        .checked_add(equity)
        .ok_or(WicklessError::MathOverflow)?;
    market.total_fees_collected = market.total_fees_collected.saturating_add(open_fee);
    market.total_positions = market
        .total_positions
        .checked_add(1)
        .ok_or(WicklessError::MathOverflow)?;

    let market_key = market.key();
    let pos = &mut ctx.accounts.position;
    pos.position_id = position_id;
    pos.owner = ctx.accounts.owner.key();
    pos.market = market_key;
    pos.is_long = is_long;
    pos.collateral_deposited = collateral_usdc;
    pos.equity = equity;
    pos.max_base_qty = max_base_qty;
    pos.active_base_qty = active_qty;
    pos.entry_price = mark_price;
    pos.last_mark_price = mark_price;
    pos.band_low = band_low;
    pos.band_high = band_high;
    pos.min_weight_bps_seen = weight_bps;
    pos.rebalance_fees_paid = 0;
    pos.taker_fees_paid = open_fee;
    pos.rebalance_ticks = 0;
    pos.opened_at = now;
    pos.closed_at = 0;
    pos.is_open = true;
    pos.bump = ctx.bumps.position;

    emit!(PositionOpened {
        market: market_key,
        position: pos.key(),
        owner: pos.owner,
        is_long,
        collateral_deposited: collateral_usdc,
        max_base_qty,
        entry_price: mark_price,
        band_low,
        band_high,
        fee_paid: open_fee,
    });

    Ok(())
}
