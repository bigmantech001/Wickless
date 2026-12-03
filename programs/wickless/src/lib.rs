use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod instructions;
pub mod math;
pub mod state;

use instructions::*;

declare_id!("AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH");

#[program]
pub mod wickless {
    use super::*;

    /// Create a soft-liquidation perpetual market and seed initial LP collateral.
    pub fn initialize_market(
        ctx: Context<InitializeMarket>,
        symbol: String,
        initial_price: u64,
        rebalance_fee_bps: u16,
        max_leverage_bps: u32,
        initial_lp_usdc: u64,
    ) -> Result<()> {
        instructions::initialize_market::handler(
            ctx,
            symbol,
            initial_price,
            rebalance_fee_bps,
            max_leverage_bps,
            initial_lp_usdc,
        )
    }

    /// Create the LP share ledger for a market, crediting the authority for the seed collateral.
    pub fn initialize_lp_pool(ctx: Context<InitializeLpPool>) -> Result<()> {
        instructions::initialize_lp_pool::handler(ctx)
    }

    /// Add LP collateral to back net trader profits and earn band-rebalancing spreads.
    pub fn deposit_lp(ctx: Context<DepositLp>, amount_usdc: u64) -> Result<()> {
        instructions::deposit_lp::handler(ctx, amount_usdc)
    }

    /// Burn LP shares for their pro-rata share of LP collateral, subject to the open-interest reserve.
    pub fn withdraw_lp(ctx: Context<WithdrawLp>, shares: u64) -> Result<()> {
        instructions::withdraw_lp::handler(ctx, shares)
    }

    /// Update mark/oracle price for the perpetual market.
    pub fn update_oracle_price(ctx: Context<UpdateOraclePrice>, new_price: u64) -> Result<()> {
        instructions::update_oracle_price::handler(ctx, new_price)
    }

    /// Open a leveraged position protected by a continuous [band_low, band_high] soft-liquidation ramp.
    pub fn open_band_position(
        ctx: Context<OpenBandPosition>,
        position_id: u64,
        collateral_usdc: u64,
        max_base_qty: u64,
        is_long: bool,
        band_low: u64,
        band_high: u64,
    ) -> Result<()> {
        instructions::open_band_position::handler(
            ctx,
            position_id,
            collateral_usdc,
            max_base_qty,
            is_long,
            band_low,
            band_high,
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
}
