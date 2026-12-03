use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::constants::{MARKET_SEED, POSITION_SEED};
use crate::errors::WicklessError;
use crate::instructions::open_band_position::adjust_market_oi;
use crate::math::compute_mtm_pnl;
use crate::state::{BandPosition, PerpMarket, PositionClosed};

#[derive(Accounts)]
pub struct ClosePosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        mut,
        seeds = [MARKET_SEED, market.symbol.as_bytes()],
        bump = market.bump,
    )]
    pub market: Account<'info, PerpMarket>,

    #[account(mut, constraint = vault.key() == market.vault)]
    pub vault: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = owner_collateral.mint == market.collateral_mint,
        constraint = owner_collateral.owner == owner.key(),
    )]
    pub owner_collateral: Account<'info, TokenAccount>,

    #[account(
        mut,
        constraint = position.market == market.key(),
        constraint = position.owner == owner.key() @ WicklessError::Unauthorized,
        constraint = position.is_open @ WicklessError::PositionClosed,
        seeds = [POSITION_SEED, market.key().as_ref(), owner.key().as_ref(), position.position_id.to_le_bytes().as_ref()],
        bump = position.bump,
    )]
    pub position: Account<'info, BandPosition>,

    pub token_program: Program<'info, Token>,
}

pub fn handler(ctx: Context<ClosePosition>) -> Result<()> {
    let market_info = ctx.accounts.market.to_account_info();
    let market_key = ctx.accounts.market.key();
    let market = &mut ctx.accounts.market;
    let pos = &mut ctx.accounts.position;

    let close_price = market.mark_price;
    let pnl = compute_mtm_pnl(pos.active_base_qty, pos.last_mark_price, close_price, pos.is_long)?;
    let final_equity = ((pos.equity as i128) + (pnl as i128)).max(0) as u64;
    let payout = final_equity.min(ctx.accounts.vault.amount);

    adjust_market_oi(market, pos.is_long, pos.active_base_qty, 0);

    // LP vault acts as counterparty for net trader PnL
    let net_pnl = (payout as i64) - (pos.collateral_deposited as i64);
    if net_pnl > 0 {
        market.total_lp_collateral = market.total_lp_collateral.saturating_sub(net_pnl as u64);
    } else if net_pnl < 0 {
        market.total_lp_collateral = market.total_lp_collateral.saturating_add((-net_pnl) as u64);
    }

    if payout > 0 {
        let symbol_bytes = market.symbol.as_bytes().to_vec();
        let bump = market.bump;
        let seeds: &[&[u8]] = &[MARKET_SEED, &symbol_bytes, &[bump]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.owner_collateral.to_account_info(),
                    authority: market_info,
                },
                &[seeds],
            ),
            payout,
        )?;
    }

    // Keep the settled payout on the closed account so clients can show realized PnL.
    pos.equity = payout;
    pos.active_base_qty = 0;
    pos.last_mark_price = close_price;
    pos.is_open = false;

    emit!(PositionClosed {
        market: market_key,
        position: pos.key(),
        owner: pos.owner,
        close_price,
        final_payout: payout,
        net_pnl,
    });

    Ok(())
}
