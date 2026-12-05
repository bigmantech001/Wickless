use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod instructions;
pub mod math;
pub mod oracle;
pub mod state;

use instructions::*;

declare_id!("AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH");

#[program]
pub mod wickless {
    use super::*;

    /// One-time setup by the program's upgrade authority: admin key and collateral mint.
    pub fn initialize_config(ctx: Context<InitializeConfig>, admin: Pubkey) -> Result<()> {
        instructions::initialize_config::handler(ctx, admin)
    }

    /// Admin: pause or resume new positions and LP deposits protocol-wide.
    pub fn set_paused(ctx: Context<SetPaused>, paused: bool) -> Result<()> {
        instructions::update_config::set_paused(ctx, paused)
    }

    /// Admin: hand the admin role to a new key (both sign).
    pub fn set_admin(ctx: Context<SetAdmin>) -> Result<()> {
        instructions::update_config::set_admin(ctx)
    }

    /// Admin: create a market with its vault and LP pool, seeded with LP capital.
    pub fn initialize_market(ctx: Context<InitializeMarket>, params: InitializeMarketParams) -> Result<()> {
        instructions::initialize_market::handler(ctx, params)
    }

    /// Admin: tune a market's fees, leverage, caps, oracle tolerances or pause it.
    pub fn update_market(ctx: Context<UpdateMarket>, params: UpdateMarketParams) -> Result<()> {
        instructions::update_market::handler(ctx, params)
    }

    /// Permissionless: copy a newer Pyth price into the market.
    pub fn sync_price(ctx: Context<SyncPrice>) -> Result<()> {
        instructions::sync_price::handler(ctx)
    }

    /// Admin, manual-oracle builds only: set the mark price of a manual market.
    pub fn update_oracle_price(ctx: Context<UpdateOraclePrice>, new_price: u64) -> Result<()> {
        instructions::update_oracle_price::handler(ctx, new_price)
    }

    /// Add LP capital; shares are minted at the pool's value at mark.
    pub fn deposit_lp(ctx: Context<DepositLp>, amount_usdc: u64, min_shares_out: u64) -> Result<()> {
        instructions::deposit_lp::handler(ctx, amount_usdc, min_shares_out)
    }

    /// Burn LP shares for their value, subject to the open-interest reserve.
    pub fn withdraw_lp(ctx: Context<WithdrawLp>, shares: u64, min_amount_out: u64) -> Result<()> {
        instructions::withdraw_lp::handler(ctx, shares, min_amount_out)
    }

    /// Open a leveraged position protected by a continuous [band_low, band_high] soft-liquidation ramp.
    #[allow(clippy::too_many_arguments)]
    pub fn open_band_position(
        ctx: Context<OpenBandPosition>,
        position_id: u64,
        collateral_usdc: u64,
        max_base_qty: u64,
        is_long: bool,
        band_low: u64,
        band_high: u64,
        price_limit: u64,
    ) -> Result<()> {
        instructions::open_band_position::handler(
            ctx,
            position_id,
            collateral_usdc,
            max_base_qty,
            is_long,
            band_low,
            band_high,
            price_limit,
        )
    }

    /// Permissionless keeper crank: adjusts active exposure along [band_low, band_high] as price moves.
    pub fn rebalance_band(ctx: Context<RebalanceBand>) -> Result<()> {
        instructions::rebalance_band::handler(ctx)
    }

    /// Settle remaining PnL and return equity USDC directly to position owner.
    pub fn close_position(ctx: Context<ClosePosition>) -> Result<()> {
        instructions::close_position::handler(ctx)
    }

    /// Permissionless: settle a position with no equity left so its collateral reaches LPs.
    pub fn settle_empty_position(ctx: Context<SettleEmptyPosition>) -> Result<()> {
        instructions::settle_empty_position::handler(ctx)
    }
}
