use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::MARKET_SEED;
use crate::errors::WicklessError;
use crate::state::PerpMarket;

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

pub fn handler(ctx: Context<DepositLp>, amount_usdc: u64) -> Result<()> {
    require!(amount_usdc > 0, WicklessError::ZeroAmount);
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

    let market = &mut ctx.accounts.market;
    market.total_lp_collateral = market
        .total_lp_collateral
        .checked_add(amount_usdc)
        .ok_or(WicklessError::MathOverflow)?;
    Ok(())
}
