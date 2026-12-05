use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::WicklessError;
use crate::state::{MarketUpdated, OracleSource, PerpMarket, ProtocolConfig};

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Default)]
pub struct UpdateMarketParams {
    pub rebalance_fee_bps: Option<u16>,
    pub taker_fee_bps: Option<u16>,
    pub max_leverage_bps: Option<u32>,
    pub min_lp_reserve_bps: Option<u16>,
    pub max_position_notional: Option<u64>,
    pub max_open_notional: Option<u64>,
    pub max_lp_collateral: Option<u64>,
    pub max_price_age_secs: Option<u32>,
    pub max_conf_bps: Option<u16>,
    pub paused: Option<bool>,
}

#[derive(Accounts)]
pub struct UpdateMarket<'info> {
    pub admin: Signer<'info>,

    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ WicklessError::Unauthorized)]
    pub config: Account<'info, ProtocolConfig>,

    #[account(mut, seeds = [MARKET_SEED, market.symbol.as_bytes()], bump = market.bump)]
    pub market: Account<'info, PerpMarket>,
}

pub fn handler(ctx: Context<UpdateMarket>, p: UpdateMarketParams) -> Result<()> {
    let m = &mut ctx.accounts.market;
    if let Some(v) = p.rebalance_fee_bps { m.rebalance_fee_bps = v; }
    if let Some(v) = p.taker_fee_bps { m.taker_fee_bps = v; }
    if let Some(v) = p.max_leverage_bps { m.max_leverage_bps = v; }
    if let Some(v) = p.min_lp_reserve_bps { m.min_lp_reserve_bps = v; }
    if let Some(v) = p.max_position_notional { m.max_position_notional = v; }
    if let Some(v) = p.max_open_notional { m.max_open_notional = v; }
    if let Some(v) = p.max_lp_collateral { m.max_lp_collateral = v; }
    if let Some(v) = p.max_price_age_secs { m.max_price_age_secs = v; }
    if let Some(v) = p.max_conf_bps { m.max_conf_bps = v; }
    if let Some(v) = p.paused { m.paused = v; }
    validate_market_params(m)?;

    emit!(MarketUpdated {
        market: m.key(),
        symbol: m.symbol.clone(),
        rebalance_fee_bps: m.rebalance_fee_bps,
        taker_fee_bps: m.taker_fee_bps,
        max_leverage_bps: m.max_leverage_bps,
        min_lp_reserve_bps: m.min_lp_reserve_bps,
        max_position_notional: m.max_position_notional,
        max_open_notional: m.max_open_notional,
        max_lp_collateral: m.max_lp_collateral,
        max_price_age_secs: m.max_price_age_secs,
        max_conf_bps: m.max_conf_bps,
        paused: m.paused,
    });
    Ok(())
}

pub fn validate_market_params(m: &PerpMarket) -> Result<()> {
    require!(m.rebalance_fee_bps <= MAX_REBALANCE_FEE_BPS, WicklessError::InvalidMarketParams);
    require!(m.taker_fee_bps <= MAX_TAKER_FEE_BPS, WicklessError::InvalidMarketParams);
    require!(
        (MIN_LEVERAGE_BPS..=MAX_LEVERAGE_BPS).contains(&m.max_leverage_bps),
        WicklessError::InvalidMarketParams
    );
    require!(
        (MIN_LP_RESERVE_BPS..=MAX_LP_RESERVE_BPS).contains(&m.min_lp_reserve_bps),
        WicklessError::InvalidMarketParams
    );
    if m.oracle_source == OracleSource::Pyth {
        require!(
            (MIN_PRICE_AGE_SECS..=MAX_PRICE_AGE_SECS).contains(&m.max_price_age_secs),
            WicklessError::InvalidMarketParams
        );
        require!(
            m.max_conf_bps > 0 && m.max_conf_bps <= MAX_CONF_BPS,
            WicklessError::InvalidMarketParams
        );
    }
    Ok(())
}
