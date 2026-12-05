use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

use crate::constants::{
    CONFIG_SEED, DEAD_LP_SHARES, LP_POSITION_SEED, MARKET_SEED, MAX_SYMBOL_LEN, VAULT_SEED,
};
use crate::errors::WicklessError;
use crate::instructions::update_market::validate_market_params;
use crate::oracle::{confidence_ok, read_pyth_price};
use crate::state::{LpDeposited, LpPosition, OracleSource, PerpMarket, ProtocolConfig};

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct InitializeMarketParams {
    pub symbol: String,
    pub oracle_source: OracleSource,
    /// Pyth feed id (ignored for manual markets).
    pub pyth_feed_id: [u8; 32],
    /// Starting price for manual markets (ignored for Pyth, which reads the oracle).
    pub initial_price: u64,
    pub max_price_age_secs: u32,
    pub max_conf_bps: u16,
    pub rebalance_fee_bps: u16,
    pub taker_fee_bps: u16,
    pub max_leverage_bps: u32,
    pub min_lp_reserve_bps: u16,
    pub max_position_notional: u64,
    pub max_open_notional: u64,
    pub max_lp_collateral: u64,
    /// Admin's seed LP capital. `DEAD_LP_SHARES` of it is locked forever.
    pub initial_lp_usdc: u64,
}

/// Creates a market, its vault and its LP pool in one step, seeded by the admin.
#[derive(Accounts)]
#[instruction(params: InitializeMarketParams)]
pub struct InitializeMarket<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,

    #[account(
        seeds = [CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ WicklessError::Unauthorized,
        has_one = collateral_mint @ WicklessError::InvalidCollateralMint,
    )]
    pub config: Box<Account<'info, ProtocolConfig>>,

    #[account(
        init,
        payer = admin,
        space = 8 + PerpMarket::INIT_SPACE,
        seeds = [MARKET_SEED, params.symbol.as_bytes()],
        bump,
    )]
    pub market: Box<Account<'info, PerpMarket>>,

    pub collateral_mint: Box<Account<'info, Mint>>,

    #[account(
        init,
        payer = admin,
        token::mint = collateral_mint,
        token::authority = market,
        seeds = [VAULT_SEED, market.key().as_ref()],
        bump,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut, token::mint = collateral_mint, token::authority = admin)]
    pub admin_collateral: Box<Account<'info, TokenAccount>>,

    #[account(
        init,
        payer = admin,
        space = 8 + LpPosition::INIT_SPACE,
        seeds = [LP_POSITION_SEED, market.key().as_ref(), admin.key().as_ref()],
        bump,
    )]
    pub admin_lp_position: Box<Account<'info, LpPosition>>,

    /// CHECK: Pyth markets: a `PriceUpdateV2` account, verified by owner, discriminator and feed
    /// id in the handler. Manual markets: ignored.
    pub oracle: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

pub fn handler(ctx: Context<InitializeMarket>, params: InitializeMarketParams) -> Result<()> {
    require!(
        !params.symbol.is_empty() && params.symbol.len() <= MAX_SYMBOL_LEN,
        WicklessError::SymbolTooLong
    );
    require!(params.initial_lp_usdc > DEAD_LP_SHARES, WicklessError::ZeroAmount);

    let now = Clock::get()?.unix_timestamp;
    let (oracle, mark_price, last_update_ts) = match params.oracle_source {
        OracleSource::Pyth => {
            let p = read_pyth_price(&ctx.accounts.oracle.to_account_info(), &params.pyth_feed_id)?;
            require!(confidence_ok(&p, params.max_conf_bps), WicklessError::OracleConfidenceTooWide);
            require!(
                now.saturating_sub(p.publish_time) <= params.max_price_age_secs as i64,
                WicklessError::StalePrice
            );
            (ctx.accounts.oracle.key(), p.price, p.publish_time)
        }
        OracleSource::Manual => {
            require!(cfg!(feature = "manual-oracle"), WicklessError::ManualOracleDisabled);
            require!(params.initial_price > 0, WicklessError::InvalidPrice);
            (Pubkey::default(), params.initial_price, now)
        }
    };

    token::transfer(
        CpiContext::new(
            ctx.accounts.token_program.to_account_info(),
            Transfer {
                from: ctx.accounts.admin_collateral.to_account_info(),
                to: ctx.accounts.vault.to_account_info(),
                authority: ctx.accounts.admin.to_account_info(),
            },
        ),
        params.initial_lp_usdc,
    )?;

    let market_key = ctx.accounts.market.key();
    let market = &mut ctx.accounts.market;
    market.collateral_mint = ctx.accounts.collateral_mint.key();
    market.vault = ctx.accounts.vault.key();
    market.symbol = params.symbol;
    market.oracle_source = params.oracle_source;
    market.oracle = oracle;
    market.pyth_feed_id = if params.oracle_source == OracleSource::Pyth {
        params.pyth_feed_id
    } else {
        [0u8; 32]
    };
    market.max_price_age_secs = params.max_price_age_secs;
    market.max_conf_bps = params.max_conf_bps;
    market.mark_price = mark_price;
    market.last_update_ts = last_update_ts;
    market.rebalance_fee_bps = params.rebalance_fee_bps;
    market.taker_fee_bps = params.taker_fee_bps;
    market.max_leverage_bps = params.max_leverage_bps;
    market.min_lp_reserve_bps = params.min_lp_reserve_bps;
    market.max_position_notional = params.max_position_notional;
    market.max_open_notional = params.max_open_notional;
    market.max_lp_collateral = params.max_lp_collateral;
    market.paused = false;
    market.total_lp_collateral = params.initial_lp_usdc;
    market.total_lp_shares = params.initial_lp_usdc;
    market.bump = ctx.bumps.market;
    validate_market_params(market)?;

    let lp = &mut ctx.accounts.admin_lp_position;
    lp.provider = ctx.accounts.admin.key();
    lp.market = market_key;
    lp.shares = params.initial_lp_usdc - DEAD_LP_SHARES;
    lp.total_deposited = params.initial_lp_usdc;
    lp.total_withdrawn = 0;
    lp.bump = ctx.bumps.admin_lp_position;

    emit!(LpDeposited {
        market: market_key,
        provider: lp.provider,
        amount_usdc: params.initial_lp_usdc,
        shares_minted: lp.shares,
        total_shares: params.initial_lp_usdc,
        total_lp_collateral: params.initial_lp_usdc,
    });
    Ok(())
}
