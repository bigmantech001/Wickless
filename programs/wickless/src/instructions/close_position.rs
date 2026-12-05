use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::{MARKET_SEED, POSITION_SEED};
use crate::errors::WicklessError;
use crate::math::{apply_pnl, compute_fee, compute_mtm_pnl};
use crate::state::{BandPosition, PerpMarket, PositionClosed};

#[derive(Accounts)]
pub struct ClosePosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(mut, seeds = [MARKET_SEED, market.symbol.as_bytes()], bump = market.bump)]
    pub market: Account<'info, PerpMarket>,

    #[account(mut, address = market.vault)]
    pub vault: Account<'info, TokenAccount>,

    #[account(mut, token::mint = market.collateral_mint, token::authority = owner)]
    pub owner_collateral: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = position.market == market.key(),
        constraint = position.owner == owner.key() @ WicklessError::Unauthorized,
        constraint = position.is_open @ WicklessError::PositionClosed,
        seeds = [POSITION_SEED, market.key().as_ref(), owner.key().as_ref(), position.position_id.to_le_bytes().as_ref()],
        bump = position.bump,
    )]
    pub position: Account<'info, BandPosition>,

    pub token_program: Program<'info, Token>,
}

pub struct Settlement {
    pub payout: u64,
    pub fee: u64,
    pub net_pnl: i64,
}

/// Settles an open position at the market's mark and removes it from the book.
///
/// The payout is capped at collateral + realized LP collateral: a winner's profit can only
/// come from LP capital, never from other traders' collateral in the shared vault.
pub fn settle_position(market: &mut PerpMarket, pos: &mut BandPosition, now: i64) -> Result<Settlement> {
    let mark = market.mark_price;
    let pnl = compute_mtm_pnl(pos.active_base_qty, pos.last_mark_price, mark, pos.is_long)?;
    let equity = apply_pnl(pos.equity, pnl);
    let fee = compute_fee(pos.active_base_qty, mark, market.taker_fee_bps)?.min(equity);
    let max_payout = pos
        .collateral_deposited
        .checked_add(market.total_lp_collateral)
        .ok_or(WicklessError::MathOverflow)?;
    let payout = (equity - fee).min(max_payout);

    market.untrack_size(pos.is_long, pos.active_base_qty, pos.max_base_qty, pos.last_mark_price)?;
    market.total_open_collateral = market
        .total_open_collateral
        .checked_sub(pos.collateral_deposited)
        .ok_or(WicklessError::MathOverflow)?;
    market.total_open_equity = market
        .total_open_equity
        .checked_sub(pos.equity)
        .ok_or(WicklessError::MathOverflow)?;
    // LPs are the counterparty: they keep losses and fees and pay profits.
    let lp_after = (market.total_lp_collateral as i128) + (pos.collateral_deposited as i128) - (payout as i128);
    market.total_lp_collateral = u64::try_from(lp_after).map_err(|_| error!(WicklessError::MathOverflow))?;
    market.total_fees_collected = market.total_fees_collected.saturating_add(fee);

    pos.equity = payout; // closed accounts keep the payout so clients can show realized PnL
    pos.active_base_qty = 0;
    pos.last_mark_price = mark;
    pos.taker_fees_paid = pos.taker_fees_paid.saturating_add(fee);
    pos.closed_at = now;
    pos.is_open = false;

    let net_pnl = i64::try_from(payout as i128 - pos.collateral_deposited as i128)
        .map_err(|_| error!(WicklessError::MathOverflow))?;
    Ok(Settlement { payout, fee, net_pnl })
}

pub fn handler(ctx: Context<ClosePosition>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let market_info = ctx.accounts.market.to_account_info();
    let market = &mut ctx.accounts.market;
    market.require_fresh_price(now)?;
    let s = settle_position(market, &mut ctx.accounts.position, now)?;
    require!(s.payout <= ctx.accounts.vault.amount, WicklessError::InsufficientVaultLiquidity);

    if s.payout > 0 {
        let symbol_bytes = market.symbol.as_bytes().to_vec();
        let seeds: &[&[u8]] = &[MARKET_SEED, &symbol_bytes, &[market.bump]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.owner_collateral.to_account_info(),
                    authority: market_info,
                },
                &[seeds],
            ),
            s.payout,
        )?;
    }

    let pos = &ctx.accounts.position;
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
