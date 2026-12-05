use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::{LP_POSITION_SEED, MARKET_SEED};
use crate::errors::WicklessError;
use crate::math::{compute_lp_reserve_requirement, compute_lp_withdraw_amount};
use crate::state::{LpPosition, LpWithdrawn, PerpMarket};

/// Burns LP shares for their value at mark, paid from realized LP collateral, as long as
/// what remains still backs the open-interest reserve.
#[derive(Accounts)]
pub struct WithdrawLp<'info> {
    #[account(mut)]
    pub provider: Signer<'info>,

    #[account(mut, seeds = [MARKET_SEED, market.symbol.as_bytes()], bump = market.bump)]
    pub market: Box<Account<'info, PerpMarket>>,

    #[account(
        mut,
        seeds = [LP_POSITION_SEED, market.key().as_ref(), provider.key().as_ref()],
        bump = lp_position.bump,
        constraint = lp_position.provider == provider.key() @ WicklessError::Unauthorized,
    )]
    pub lp_position: Box<Account<'info, LpPosition>>,

    #[account(mut, address = market.vault)]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut, token::mint = market.collateral_mint, token::authority = provider)]
    pub provider_collateral: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
}

pub fn handler(ctx: Context<WithdrawLp>, shares: u64, min_amount_out: u64) -> Result<()> {
    require!(shares > 0, WicklessError::ZeroAmount);
    require!(shares <= ctx.accounts.lp_position.shares, WicklessError::InsufficientShares);

    let market_info = ctx.accounts.market.to_account_info();
    let market = &mut ctx.accounts.market;
    market.require_fresh_price(Clock::get()?.unix_timestamp)?;

    let amount = compute_lp_withdraw_amount(shares, market.total_lp_shares, market.lp_value()?)?;
    require!(amount > 0, WicklessError::ZeroAmount);
    require!(amount >= min_amount_out, WicklessError::SlippageExceeded);
    require!(amount <= ctx.accounts.vault.amount, WicklessError::InsufficientVaultLiquidity);

    // Unrealized trader losses count toward share value but are not cash yet: withdrawals
    // come out of realized LP collateral and must leave the reserve behind.
    let remaining = market
        .total_lp_collateral
        .checked_sub(amount)
        .ok_or(WicklessError::LpReserveBreached)?;
    let reserve = compute_lp_reserve_requirement(
        market.total_long_max_qty,
        market.total_short_max_qty,
        market.mark_price,
        market.min_lp_reserve_bps,
    )?;
    require!(remaining >= reserve, WicklessError::LpReserveBreached);

    let symbol_bytes = market.symbol.as_bytes().to_vec();
    let seeds: &[&[u8]] = &[MARKET_SEED, &symbol_bytes, &[market.bump]];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.vault.to_account_info(),
                to: ctx.accounts.provider_collateral.to_account_info(),
                authority: market_info,
            },
            &[seeds],
        ),
        amount,
    )?;

    market.total_lp_collateral = remaining;
    market.total_lp_shares = market
        .total_lp_shares
        .checked_sub(shares)
        .ok_or(WicklessError::MathOverflow)?;

    let lp = &mut ctx.accounts.lp_position;
    lp.shares = lp.shares.checked_sub(shares).ok_or(WicklessError::MathOverflow)?;
    lp.total_withdrawn = lp
        .total_withdrawn
        .checked_add(amount)
        .ok_or(WicklessError::MathOverflow)?;

    emit!(LpWithdrawn {
        market: market.key(),
        provider: lp.provider,
        amount_usdc: amount,
        shares_burned: shares,
        total_shares: market.total_lp_shares,
        total_lp_collateral: market.total_lp_collateral,
    });
    Ok(())
}
