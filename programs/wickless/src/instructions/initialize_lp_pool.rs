use anchor_lang::prelude::*;

use crate::constants::{LP_POOL_SEED, LP_POSITION_SEED, MARKET_SEED};
use crate::errors::WicklessError;
use crate::state::{LpDeposited, LpPool, LpPosition, PerpMarket};

/// Creates a market's LP share ledger and credits the market authority with shares
/// for the collateral already in the vault, so later depositors cannot capture it.
#[derive(Accounts)]
pub struct InitializeLpPool<'info> {
    #[account(mut, constraint = authority.key() == market.authority @ WicklessError::Unauthorized)]
    pub authority: Signer<'info>,

    #[account(
        seeds = [MARKET_SEED, market.symbol.as_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, PerpMarket>,

    #[account(
        init,
        payer = authority,
        space = 8 + LpPool::INIT_SPACE,
        seeds = [LP_POOL_SEED, market.key().as_ref()],
        bump,
    )]
    pub lp_pool: Account<'info, LpPool>,

    #[account(
        init,
        payer = authority,
        space = 8 + LpPosition::INIT_SPACE,
        seeds = [LP_POSITION_SEED, market.key().as_ref(), authority.key().as_ref()],
        bump,
    )]
    pub authority_lp_position: Account<'info, LpPosition>,

    pub system_program: Program<'info, System>,
}

pub fn handler(ctx: Context<InitializeLpPool>) -> Result<()> {
    let market_key = ctx.accounts.market.key();
    let seed_collateral = ctx.accounts.market.total_lp_collateral;

    let pool = &mut ctx.accounts.lp_pool;
    pool.market = market_key;
    pool.total_shares = seed_collateral;
    pool.bump = ctx.bumps.lp_pool;

    let lp = &mut ctx.accounts.authority_lp_position;
    lp.provider = ctx.accounts.authority.key();
    lp.market = market_key;
    lp.shares = seed_collateral;
    lp.total_deposited = seed_collateral;
    lp.total_withdrawn = 0;
    lp.bump = ctx.bumps.authority_lp_position;

    emit!(LpDeposited {
        market: market_key,
        provider: lp.provider,
        amount_usdc: seed_collateral,
        shares_minted: seed_collateral,
        total_shares: seed_collateral,
        total_lp_collateral: seed_collateral,
    });

    Ok(())
}
