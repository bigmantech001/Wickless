use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::constants::{MARKET_SEED, MAX_SYMBOL_LEN, VAULT_SEED};
use crate::errors::WicklessError;
use crate::state::PerpMarket;

#[derive(Accounts)]
#[instruction(symbol: String)]
pub struct InitializeMarket<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,

    #[account(
        init,
        payer = authority,
        space = 8 + PerpMarket::INIT_SPACE,
        seeds = [MARKET_SEED, symbol.as_bytes()],
        bump,
    )]
    pub market: Account<'info, PerpMarket>,

    pub collateral_mint: Account<'info, Mint>,

    #[account(
        init,
        payer = authority,
        token::mint = collateral_mint,
        token::authority = market,
        seeds = [VAULT_SEED, market.key().as_ref()],
        bump,
    )]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = authority_collateral.mint == collateral_mint.key(),
        constraint = authority_collateral.owner == authority.key(),
    )]
    pub authority_collateral: Account<'info, TokenAccount>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub rent: Sysvar<'info, Rent>,
}

pub fn handler(
    ctx: Context<InitializeMarket>,
    symbol: String,
    initial_price: u64,
    rebalance_fee_bps: u16,
    max_leverage_bps: u32,
    initial_lp_usdc: u64,
) -> Result<()> {
    require!(!symbol.is_empty() && symbol.len() <= MAX_SYMBOL_LEN, WicklessError::SymbolTooLong);
    require!(initial_price > 0, WicklessError::InvalidPrice);
    require!(initial_lp_usdc > 0, WicklessError::ZeroAmount);

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.authority_collateral.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.authority.to_account_info(),
            },
        ),
        initial_lp_usdc,
    )?;

    let clock = Clock::get()?;
    let market = &mut ctx.accounts.market;
    market.authority = ctx.accounts.authority.key();
    market.collateral_mint = ctx.accounts.collateral_mint.key();
    market.vault = ctx.accounts.vault.key();
    market.symbol = symbol;
    market.mark_price = initial_price;
    market.last_update_ts = clock.unix_timestamp;
    market.total_lp_collateral = initial_lp_usdc;
    market.total_long_qty = 0;
    market.total_short_qty = 0;
    market.total_positions = 0;
    market.rebalance_count = 0;
    market.wick_saves_count = 0;
    market.rebalance_fee_bps = rebalance_fee_bps;
    market.max_leverage_bps = max_leverage_bps;
    market.bump = ctx.bumps.market;

    Ok(())
}
