use anchor_lang::prelude::*;

use crate::constants::{BPS_SCALE, MAX_BAND_RISK_BPS, MICRO_SCALE};
use crate::errors::WicklessError;

/// Continuous soft-liquidation weight w(P) in bps [0, 10_000].
/// Long:  w=10_000 above P_high, w=0 below P_low, linear ramp inside [P_low, P_high].
/// Short: w=10_000 below P_low,  w=0 above P_high, linear ramp inside [P_low, P_high].
pub fn compute_band_weight_bps(
    mark_price: u64,
    band_low: u64,
    band_high: u64,
    is_long: bool,
) -> Result<u16> {
    require!(band_low > 0 && band_high > band_low, WicklessError::InvalidBandBounds);
    let width = (band_high - band_low) as u128;

    if is_long {
        if mark_price >= band_high {
            return Ok(10_000);
        }
        if mark_price <= band_low {
            return Ok(0);
        }
        let w = ((mark_price - band_low) as u128)
            .checked_mul(BPS_SCALE)
            .ok_or(WicklessError::MathOverflow)?
            / width;
        Ok(w as u16)
    } else {
        if mark_price <= band_low {
            return Ok(10_000);
        }
        if mark_price >= band_high {
            return Ok(0);
        }
        let w = ((band_high - mark_price) as u128)
            .checked_mul(BPS_SCALE)
            .ok_or(WicklessError::MathOverflow)?
            / width;
        Ok(w as u16)
    }
}

/// Validates that worst-case continuous loss from `entry_price` through `band_low`/`band_high`
/// plus max band rebalance fees stays strictly within `92%` of deposited collateral.
pub fn validate_band_solvency(
    collateral_usdc: u64,
    max_base_qty: u64,
    entry_price: u64,
    band_low: u64,
    band_high: u64,
    is_long: bool,
    rebalance_fee_bps: u16,
    max_leverage_bps: u32,
) -> Result<()> {
    require!(collateral_usdc > 0 && max_base_qty > 0, WicklessError::ZeroAmount);
    require!(entry_price > 0 && band_low > 0 && band_high > band_low, WicklessError::InvalidBandBounds);

    let notional = (max_base_qty as u128)
        .checked_mul(entry_price as u128)
        .ok_or(WicklessError::MathOverflow)?
        / MICRO_SCALE;
    let max_notional = (collateral_usdc as u128)
        .checked_mul(max_leverage_bps as u128)
        .ok_or(WicklessError::MathOverflow)?
        / BPS_SCALE;
    require!(notional <= max_notional, WicklessError::MaxLeverageExceeded);

    let band_width = (band_high - band_low) as u128;
    let worst_price_loss = if is_long {
        require!(band_high <= entry_price, WicklessError::InvalidBandBounds);
        let above_band_drop = (entry_price - band_high) as u128;
        let effective_drop = above_band_drop
            .checked_add(band_width / 2)
            .ok_or(WicklessError::MathOverflow)?;
        (max_base_qty as u128)
            .checked_mul(effective_drop)
            .ok_or(WicklessError::MathOverflow)?
            / MICRO_SCALE
    } else {
        require!(band_low >= entry_price, WicklessError::InvalidBandBounds);
        let below_band_rise = (band_low - entry_price) as u128;
        let effective_rise = below_band_rise
            .checked_add(band_width / 2)
            .ok_or(WicklessError::MathOverflow)?;
        (max_base_qty as u128)
            .checked_mul(effective_rise)
            .ok_or(WicklessError::MathOverflow)?
            / MICRO_SCALE
    };

    let max_band_fees = (max_base_qty as u128)
        .checked_mul(band_high as u128)
        .ok_or(WicklessError::MathOverflow)?
        .checked_mul(rebalance_fee_bps as u128)
        .ok_or(WicklessError::MathOverflow)?
        / (MICRO_SCALE * BPS_SCALE);

    let max_allowed_loss = (collateral_usdc as u128)
        .checked_mul(MAX_BAND_RISK_BPS)
        .ok_or(WicklessError::MathOverflow)?
        / BPS_SCALE;

    require!(
        worst_price_loss + max_band_fees <= max_allowed_loss,
        WicklessError::BandSolvencyExceeded
    );

    Ok(())
}

/// Signed mark-to-market PnL in 6-decimal USDC for `qty` held between `prev_price` and `next_price`.
pub fn compute_mtm_pnl(
    qty: u64,
    prev_price: u64,
    next_price: u64,
    is_long: bool,
) -> Result<i64> {
    if qty == 0 || prev_price == next_price {
        return Ok(0);
    }
    let price_diff = if is_long {
        next_price as i128 - prev_price as i128
    } else {
        prev_price as i128 - next_price as i128
    };
    let pnl = (qty as i128)
        .checked_mul(price_diff)
        .ok_or(WicklessError::MathOverflow)?
        / (MICRO_SCALE as i128);
    Ok(pnl as i64)
}

/// Target active base qty honoring both soft-band weight and current equity leverage cap.
pub fn compute_target_qty(
    max_base_qty: u64,
    weight_bps: u16,
    equity: u64,
    mark_price: u64,
    max_leverage_bps: u32,
) -> Result<u64> {
    if weight_bps == 0 || equity == 0 || mark_price == 0 {
        return Ok(0);
    }
    let band_qty = (max_base_qty as u128)
        .checked_mul(weight_bps as u128)
        .ok_or(WicklessError::MathOverflow)?
        / BPS_SCALE;

    let equity_cap_notional = (equity as u128)
        .checked_mul(max_leverage_bps as u128)
        .ok_or(WicklessError::MathOverflow)?
        / BPS_SCALE;
    let equity_cap_qty = equity_cap_notional
        .checked_mul(MICRO_SCALE)
        .ok_or(WicklessError::MathOverflow)?
        / (mark_price as u128);

    Ok(band_qty.min(equity_cap_qty) as u64)
}

/// Rebalance fee in 6-decimal USDC charged on `|delta_qty| * mark_price`.
pub fn compute_rebalance_fee(
    prev_qty: u64,
    new_qty: u64,
    mark_price: u64,
    fee_bps: u16,
) -> Result<u64> {
    let delta_qty = prev_qty.abs_diff(new_qty);
    if delta_qty == 0 || fee_bps == 0 {
        return Ok(0);
    }
    let delta_notional = (delta_qty as u128)
        .checked_mul(mark_price as u128)
        .ok_or(WicklessError::MathOverflow)?
        / MICRO_SCALE;
    let fee = delta_notional
        .checked_mul(fee_bps as u128)
        .ok_or(WicklessError::MathOverflow)?
        / BPS_SCALE;
    Ok(fee as u64)
}
