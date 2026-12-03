use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::{LP_POOL_SEED, LP_POSITION_SEED, MARKET_SEED};
use crate::errors::WicklessError;
use crate::math::compute_lp_shares_for_deposit;
use crate::state::{LpDeposited, LpPool, LpPosition, PerpMarket};

#[derive(Accounts)]
pub struct DepositLp<'info> {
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
        init_if_needed,
        payer = provider,
        space = 8 + LpPosition::INIT_SPACE,
        seeds = [LP_POSITION_SEED, market.key().as_ref(), provider.key().as_ref()],
        bump,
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
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<DepositLp>, amount_usdc: u64) -> Result<()> {
    require!(amount_usdc > 0, WicklessError::ZeroAmount);

    let shares = compute_lp_shares_for_deposit(
        amount_usdc,
        ctx.accounts.lp_pool.total_shares,
        ctx.accounts.market.total_lp_collateral,
    )?;
    require!(shares > 0, WicklessError::ZeroAmount);

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.provider_collateral.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.provider.to_account_info(),
            },
        ),
        amount_usdc,
    )?;

    let market_key = ctx.accounts.market.key();
    let market = &mut ctx.accounts.market;
    market.total_lp_collateral = market
        .total_lp_collateral
        .checked_add(amount_usdc)
        .ok_or(WicklessError::MathOverflow)?;

    let pool = &mut ctx.accounts.lp_pool;
    pool.total_shares = pool
        .total_shares
        .checked_add(shares)
        .ok_or(WicklessError::MathOverflow)?;

    let lp = &mut ctx.accounts.lp_position;
    if lp.provider == Pubkey::default() {
        lp.provider = ctx.accounts.provider.key();
        lp.market = market_key;
        lp.bump = ctx.bumps.lp_position;
    }
    lp.shares = lp.shares.checked_add(shares).ok_or(WicklessError::MathOverflow)?;
    lp.total_deposited = lp
        .total_deposited
        .checked_add(amount_usdc)
        .ok_or(WicklessError::MathOverflow)?;

    emit!(LpDeposited {
        market: market_key,
        provider: lp.provider,
        amount_usdc,
        shares_minted: shares,
        total_shares: pool.total_shares,
        total_lp_collateral: market.total_lp_collateral,
    });

    Ok(())
}
