use anchor_lang::prelude::*;

use crate::constants::MARKET_SEED;
use crate::errors::WicklessError;
use crate::oracle::{confidence_ok, read_pyth_price};
use crate::state::{OracleSource, PerpMarket};

/// Permissionless: copies a newer Pyth price into the market. Clients put it in front of
/// trades and keeper cranks in the same transaction.
#[derive(Accounts)]
pub struct SyncPrice<'info> {
    #[account(mut, seeds = [MARKET_SEED, market.symbol.as_bytes()], bump = market.bump)]
    pub market: Account<'info, PerpMarket>,

    /// CHECK: must be the market's configured Pyth account; contents verified by `read_pyth_price`.
    #[account(address = market.oracle @ WicklessError::OracleMismatch)]
    pub oracle: UncheckedAccount<'info>,
}

pub fn handler(ctx: Context<SyncPrice>) -> Result<()> {
    let market = &mut ctx.accounts.market;
    require!(market.oracle_source == OracleSource::Pyth, WicklessError::OracleMismatch);
    let p = read_pyth_price(&ctx.accounts.oracle.to_account_info(), &market.pyth_feed_id)?;

    // Only move forward in time, so nobody can replay an older signed update.
    // Not an error: another transaction may have synced first.
    if p.publish_time <= market.last_update_ts {
        return Ok(());
    }
    // Keep the last good price rather than adopt an uncertain one; trades fail on staleness
    // until the feed tightens.
    if !confidence_ok(&p, market.max_conf_bps) {
        msg!("Pyth confidence {} too wide for price {}; keeping previous mark", p.conf, p.price);
        return Ok(());
    }
    market.mark_price = p.price;
    market.last_update_ts = p.publish_time;
    Ok(())
}
