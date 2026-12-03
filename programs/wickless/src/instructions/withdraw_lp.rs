use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::{LP_POOL_SEED, LP_POSITION_SEED, MARKET_SEED};
use crate::errors::WicklessError;
use crate::math::{compute_lp_reserve_requirement, compute_lp_withdraw_amount};
use crate::state::{LpPool, LpPosition, LpWithdrawn, PerpMarket};

/// Burns LP shares for their pro-rata USDC, as long as the vault keeps
/// its open-interest reserve (20% of open notional at mark).
#[derive(Accounts)]
pub struct WithdrawLp<'info> {
    #[account(mut)]
    pub provider: Signer<'info>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.symbol.as_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, PerpMarket>,

    #[account(
        mut,
        seeds = [LP_POOL_SEED, market.key().as_ref()],
        bump = lp_pool.bump,
        constraint = lp_pool.market == market.key(),
    )]
    pub lp_pool: Account<'info, LpPool>,

    #[account(
        mut,
        seeds = [LP_POSITION_SEED, market.key().as_ref(), provider.key().as_ref()],
        bump = lp_position.bump,
        constraint = lp_position.provider == provider.key() @ WicklessError::Unauthorized,
    )]
    pub lp_position: Account<'info, LpPosition>,

    #[account(mut, constraint = vault.key() == market.vault)]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = provider_collateral.mint == market.collateral_mint,
        constraint = provider_collateral.owner == provider.key(),
    )]
    pub provider_collateral: Account<'info, TokenAccount>,

    pub token_program: Program<'info, Token>,
}

pub fn handler(ctx: Context<WithdrawLp>, shares: u64) -> Result<()> {
    require!(shares > 0, WicklessError::ZeroAmount);
    require!(
        shares <= ctx.accounts.lp_position.shares,
        WicklessError::InsufficientShares
    );

    let market_info = ctx.accounts.market.to_account_info();
    let market_key = ctx.accounts.market.key();
    let market = &mut ctx.accounts.market;

    let amount = compute_lp_withdraw_amount(
        shares,
        ctx.accounts.lp_pool.total_shares,
        market.total_lp_collateral,
    )?;
    require!(amount > 0, WicklessError::ZeroAmount);
    require!(
        amount <= ctx.accounts.vault.amount,
        WicklessError::InsufficientVaultLiquidity
    );

    let reserve = compute_lp_reserve_requirement(
        market.total_long_qty,
        market.total_short_qty,
        market.mark_price,
    )?;
    let remaining = market
        .total_lp_collateral
        .checked_sub(amount)
        .ok_or(WicklessError::MathOverflow)?;
    require!(remaining >= reserve, WicklessError::LpReserveBreached);

    let symbol_bytes = market.symbol.as_bytes().to_vec();
    let bump = market.bump;
    let seeds: &[&[u8]] = &[MARKET_SEED, &symbol_bytes, &[bump]];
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

    let pool = &mut ctx.accounts.lp_pool;
    pool.total_shares = pool
        .total_shares
        .checked_sub(shares)
        .ok_or(WicklessError::MathOverflow)?;

    let lp = &mut ctx.accounts.lp_position;
    lp.shares = lp.shares.checked_sub(shares).ok_or(WicklessError::MathOverflow)?;
    lp.total_withdrawn = lp
        .total_withdrawn
        .checked_add(amount)
        .ok_or(WicklessError::MathOverflow)?;

    emit!(LpWithdrawn {
        market: market_key,
        provider: lp.provider,
        amount_usdc: amount,
        shares_burned: shares,
        total_shares: pool.total_shares,
        total_lp_collateral: market.total_lp_collateral,
    });

    Ok(())
}
