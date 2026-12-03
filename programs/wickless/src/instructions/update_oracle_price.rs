use anchor_lang::prelude::*;

use crate::constants::MARKET_SEED;
use crate::errors::WicklessError;
use crate::state::PerpMarket;

#[derive(Accounts)]
pub struct UpdateOraclePrice<'info> {
    #[account(constraint = authority.key() == market.authority @ WicklessError::Unauthorized)]
    pub authority: Signer<'info>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.symbol.as_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, PerpMarket>,
}

pub fn handler(ctx: Context<UpdateOraclePrice>, new_price: u64) -> Result<()> {
    require!(new_price > 0, WicklessError::InvalidPrice);
    let clock = Clock::get()?;
    let market = &mut ctx.accounts.market;
    market.mark_price = new_price;
    market.last_update_ts = clock.unix_timestamp;
    Ok(())
}
