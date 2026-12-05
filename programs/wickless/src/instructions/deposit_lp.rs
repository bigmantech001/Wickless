use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::{CONFIG_SEED, LP_POSITION_SEED, MARKET_SEED};
use crate::errors::WicklessError;
use crate::math::compute_lp_shares_for_deposit;
use crate::state::{LpDeposited, LpPosition, PerpMarket, ProtocolConfig};

#[derive(Accounts)]
pub struct DepositLp<'info> {
    #[account(mut)]
    pub provider: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Box<Account<'info, ProtocolConfig>>,

    #[account(mut, seeds = [MARKET_SEED, market.symbol.as_bytes()], bump = market.bump)]
    pub market: Box<Account<'info, PerpMarket>>,

    #[account(
        init_if_needed,
        payer = provider,
        space = 8 + LpPosition::INIT_SPACE,
        seeds = [LP_POSITION_SEED, market.key().as_ref(), provider.key().as_ref()],
        bump,
    )]
    pub lp_position: Box<Account<'info, LpPosition>>,

    #[account(mut, address = market.vault)]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut, token::mint = market.collateral_mint, token::authority = provider)]
    pub provider_collateral: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<DepositLp>, amount_usdc: u64, min_shares_out: u64) -> Result<()> {
    let market = &mut ctx.accounts.market;
    market.require_accepting_risk(&ctx.accounts.config)?;
    // Shares are priced at the pool's value at mark, so the mark must be current.
    market.require_fresh_price(Clock::get()?.unix_timestamp)?;
    require!(amount_usdc > 0, WicklessError::ZeroAmount);

    let new_lp_collateral = market
        .total_lp_collateral
        .checked_add(amount_usdc)
        .ok_or(WicklessError::MathOverflow)?;
    if market.max_lp_collateral > 0 {
        require!(new_lp_collateral <= market.max_lp_collateral, WicklessError::LpCapExceeded);
    }

    let shares = compute_lp_shares_for_deposit(amount_usdc, market.total_lp_shares, market.lp_value()?)?;
    require!(shares > 0, WicklessError::ZeroAmount);
    require!(shares >= min_shares_out, WicklessError::SlippageExceeded);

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

    market.total_lp_collateral = new_lp_collateral;
    market.total_lp_shares = market
        .total_lp_shares
        .checked_add(shares)
        .ok_or(WicklessError::MathOverflow)?;

    let lp = &mut ctx.accounts.lp_position;
    lp.provider = ctx.accounts.provider.key();
    lp.market = market.key();
    lp.shares = lp.shares.checked_add(shares).ok_or(WicklessError::MathOverflow)?;
    lp.total_deposited = lp
        .total_deposited
        .checked_add(amount_usdc)
        .ok_or(WicklessError::MathOverflow)?;
    lp.bump = ctx.bumps.lp_position;

    emit!(LpDeposited {
        market: market.key(),
        provider: lp.provider,
        amount_usdc,
        shares_minted: shares,
        total_shares: market.total_lp_shares,
        total_lp_collateral: market.total_lp_collateral,
    });
    Ok(())
}
