use anchor_lang::prelude::*;

use crate::constants::{CONFIG_SEED, MARKET_SEED};
use crate::errors::WicklessError;
use crate::state::{OracleSource, PerpMarket, ProtocolConfig};

/// Admin-set price for manual markets. Compiled to an error unless the program is built with
/// the `manual-oracle` feature (localnet and devnet demos only).
#[derive(Accounts)]
pub struct UpdateOraclePrice<'info> {
    pub admin: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ WicklessError::Unauthorized)]
    pub config: Account<'info, ProtocolConfig>,

    #[account(mut, seeds = [MARKET_SEED, market.symbol.as_bytes()], bump = market.bump)]
    pub market: Account<'info, PerpMarket>,
}

pub fn handler(ctx: Context<UpdateOraclePrice>, new_price: u64) -> Result<()> {
    require!(cfg!(feature = "manual-oracle"), WicklessError::ManualOracleDisabled);
    let market = &mut ctx.accounts.market;
    require!(market.oracle_source == OracleSource::Manual, WicklessError::OracleMismatch);
    require!(new_price > 0, WicklessError::InvalidPrice);
    market.mark_price = new_price;
    market.last_update_ts = Clock::get()?.unix_timestamp;
    Ok(())
}
