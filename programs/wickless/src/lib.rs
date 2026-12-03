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

    /// Update mark/oracle price for the perpetual market.
    pub fn update_oracle_price(ctx: Context<UpdateOraclePrice>, new_price: u64) -> Result<()> {
        instructions::update_oracle_price::handler(ctx, new_price)
    }
}
