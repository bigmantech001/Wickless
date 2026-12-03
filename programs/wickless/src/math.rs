use anchor_lang::prelude::*;

use crate::constants::{BPS_SCALE, MAX_BAND_RISK_BPS, MICRO_SCALE, MIN_LP_RESERVE_BPS};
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

/// Largest full-weight base qty whose worst-case loss, if price ran from `mark_price`
/// continuously through the band to its far edge, stays within 92% of `equity`.
/// This is the open-time solvency check re-applied to current equity, so a position that
/// has lost money is never re-levered beyond what its band can protect.
pub fn compute_solvency_capped_qty(
    equity: u64,
    mark_price: u64,
    band_low: u64,
    band_high: u64,
    is_long: bool,
) -> Result<u64> {
    require!(band_low > 0 && band_high > band_low, WicklessError::InvalidBandBounds);
    let width = (band_high - band_low) as u128;
    let mark = mark_price as u128;
    let (low, high) = (band_low as u128, band_high as u128);

    // Loss per whole base unit (micro-USD) on the remaining path through the ramp.
    let loss_per_unit = if is_long {
        if mark >= high {
            (mark - high) + width / 2
        } else if mark > low {
            (mark - low) * (mark - low) / (2 * width)
        } else {
            return Ok(u64::MAX); // weight is already 0
        }
    } else if mark <= low {
        (low - mark) + width / 2
    } else if mark < high {
        (high - mark) * (high - mark) / (2 * width)
    } else {
        return Ok(u64::MAX);
    };
    if loss_per_unit == 0 {
        return Ok(u64::MAX);
    }

    let allowed_loss = (equity as u128)
        .checked_mul(MAX_BAND_RISK_BPS)
        .ok_or(WicklessError::MathOverflow)?
        / BPS_SCALE;
    let cap = allowed_loss
        .checked_mul(MICRO_SCALE)
        .ok_or(WicklessError::MathOverflow)?
        / loss_per_unit;
    Ok(u64::try_from(cap).unwrap_or(u64::MAX))
}

/// Active base qty for a band position: the band weight applied to a full size that is
/// capped by both the solvency envelope on current equity and the market leverage limit.
#[allow(clippy::too_many_arguments)]
pub fn compute_band_target_qty(
    max_base_qty: u64,
    equity: u64,
    mark_price: u64,
    band_low: u64,
    band_high: u64,
    is_long: bool,
    max_leverage_bps: u32,
) -> Result<(u16, u64)> {
    let weight_bps = compute_band_weight_bps(mark_price, band_low, band_high, is_long)?;
    let full_qty = max_base_qty.min(compute_solvency_capped_qty(
        equity, mark_price, band_low, band_high, is_long,
    )?);
    let qty = compute_target_qty(full_qty, weight_bps, equity, mark_price, max_leverage_bps)?;
    Ok((weight_bps, qty))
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

/// LP shares minted for `amount_usdc` at the pool's current share price.
/// An empty pool mints 1 share per micro-USDC.
pub fn compute_lp_shares_for_deposit(
    amount_usdc: u64,
    total_shares: u64,
    total_lp_collateral: u64,
) -> Result<u64> {
    require!(amount_usdc > 0, WicklessError::ZeroAmount);
    if total_shares == 0 {
        return Ok(amount_usdc);
    }
    require!(total_lp_collateral > 0, WicklessError::LpPoolInsolvent);
    let shares = (amount_usdc as u128)
        .checked_mul(total_shares as u128)
        .ok_or(WicklessError::MathOverflow)?
        / (total_lp_collateral as u128);
    u64::try_from(shares).map_err(|_| error!(WicklessError::MathOverflow))
}

/// USDC owed for burning `shares`, rounded down in the pool's favour.
pub fn compute_lp_withdraw_amount(
    shares: u64,
    total_shares: u64,
    total_lp_collateral: u64,
) -> Result<u64> {
    require!(shares > 0, WicklessError::ZeroAmount);
    require!(shares <= total_shares, WicklessError::InsufficientShares);
    let amount = (shares as u128)
        .checked_mul(total_lp_collateral as u128)
        .ok_or(WicklessError::MathOverflow)?
        / (total_shares as u128);
    Ok(amount as u64)
}

/// LP collateral that must remain after a withdrawal: 20% of open notional at mark.
pub fn compute_lp_reserve_requirement(
    total_long_qty: u64,
    total_short_qty: u64,
    mark_price: u64,
) -> Result<u64> {
    let open_qty = (total_long_qty as u128)
        .checked_add(total_short_qty as u128)
        .ok_or(WicklessError::MathOverflow)?;
    let open_notional = open_qty
        .checked_mul(mark_price as u128)
        .ok_or(WicklessError::MathOverflow)?
        / MICRO_SCALE;
    let reserve = open_notional
        .checked_mul(MIN_LP_RESERVE_BPS)
        .ok_or(WicklessError::MathOverflow)?
        / BPS_SCALE;
    u64::try_from(reserve).map_err(|_| error!(WicklessError::MathOverflow))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_lp_shares_round_trip_and_pricing() {
        // Empty pool bootstraps 1:1
        assert_eq!(compute_lp_shares_for_deposit(1_000_000, 0, 0).unwrap(), 1_000_000);

        // Pool earned 10%: $110 collateral backing 100 shares -> $11 buys 10 shares
        assert_eq!(
            compute_lp_shares_for_deposit(11_000_000, 100_000_000, 110_000_000).unwrap(),
            10_000_000
        );
        // Burning those 10 shares returns the same $11
        assert_eq!(
            compute_lp_withdraw_amount(10_000_000, 110_000_000, 121_000_000).unwrap(),
            11_000_000
        );

        // Cannot burn more shares than exist, or zero shares
        assert!(compute_lp_withdraw_amount(5, 4, 100).is_err());
        assert!(compute_lp_withdraw_amount(0, 4, 100).is_err());
        // Shares outstanding with zero collateral is insolvent
        assert!(compute_lp_shares_for_deposit(1_000_000, 50, 0).is_err());
    }

    /// Replays one position path and returns (equity, active_qty) after each tick.
    fn run_path(
        collateral: u64,
        max_qty: u64,
        band: (u64, u64),
        prices: &[u64],
        target: fn(u64, u64, u64, u64, u64) -> u64,
    ) -> Vec<(u64, u64)> {
        let mut equity = collateral;
        let mut qty = max_qty;
        let mut last = 200_000_000u64;
        prices
            .iter()
            .map(|&p| {
                let pnl = compute_mtm_pnl(qty, last, p, true).unwrap();
                equity = ((equity as i64) + pnl).max(0) as u64;
                let next = target(max_qty, equity, p, band.0, band.1);
                equity = equity.saturating_sub(compute_rebalance_fee(qty, next, p, 15).unwrap());
                qty = next;
                last = p;
                (equity, qty)
            })
            .collect()
    }

    #[test]
    fn test_losing_position_is_not_relevered_past_its_band() {
        // 5x long: $500 collateral, 12.5 SOL, band [$164, $180]. Two gap moves with no cranks
        // in between: -17% wick and back, then a -12% dip that stays inside the band.
        let band = (164_000_000, 180_000_000);
        let path = [166_000_000, 200_000_000, 176_000_000];

        // Old sizing: re-levers remaining equity to the 15x market max at the top of the band.
        let old = run_path(500_000_000, 12_500_000, band, &path, |max, eq, p, lo, hi| {
            let w = compute_band_weight_bps(p, lo, hi, true).unwrap();
            compute_target_qty(max, w, eq, p, 150_000).unwrap()
        });
        assert_eq!(old[2].0, 0, "old sizing is wiped out by a -12% move inside the band");

        // New sizing keeps worst-case remaining loss within 92% of current equity.
        let new = run_path(500_000_000, 12_500_000, band, &path, |max, eq, p, lo, hi| {
            compute_band_target_qty(max, eq, p, lo, hi, true, 150_000).unwrap().1
        });
        let (eq_after_recovery, qty_after_recovery) = new[1];
        assert!(qty_after_recovery < 12_500_000, "re-entry is capped after losses");
        // A continuous fall from $200 through the band costs qty * ($20 + $8): it can no longer
        // exceed equity (sized at 92% of pre-fee equity; the rest absorbs the re-entry fee).
        assert!(qty_after_recovery as u128 * 28 <= eq_after_recovery as u128);
        assert!(new[2].0 > 0, "position survives the -12% move, got equity {}", new[2].0);
    }

    #[test]
    fn test_solvency_cap_never_binds_on_a_valid_fresh_position() {
        // Same numbers as test_band_solvency_valid_and_rejected's accepted case.
        let cap = compute_solvency_capped_qty(200_000_000, 200_000_000, 164_000_000, 180_000_000, true).unwrap();
        assert!(cap >= 5_000_000);
        let (w, qty) =
            compute_band_target_qty(5_000_000, 200_000_000, 200_000_000, 164_000_000, 180_000_000, true, 150_000)
                .unwrap();
        assert_eq!((w, qty), (10_000, 5_000_000));
        // Below the band a long has no exposure at all
        let (w, qty) =
            compute_band_target_qty(5_000_000, 200_000_000, 160_000_000, 164_000_000, 180_000_000, true, 150_000)
                .unwrap();
        assert_eq!((w, qty), (0, 0));
    }

    #[test]
    fn test_lp_reserve_requirement() {
        // 12.5 SOL long + 2.5 SOL short at $200 = $3,000 open notional -> $600 reserve
        assert_eq!(
            compute_lp_reserve_requirement(12_500_000, 2_500_000, 200_000_000).unwrap(),
            600_000_000
        );
        assert_eq!(compute_lp_reserve_requirement(0, 0, 200_000_000).unwrap(), 0);
    }

    #[test]
    fn test_band_weights_long_and_short() {
        // Long band [$168, $182]
        assert_eq!(compute_band_weight_bps(200_000_000, 168_000_000, 182_000_000, true).unwrap(), 10_000);
        assert_eq!(compute_band_weight_bps(175_000_000, 168_000_000, 182_000_000, true).unwrap(), 5_000);
        assert_eq!(compute_band_weight_bps(168_000_000, 168_000_000, 182_000_000, true).unwrap(), 0);

        // Short band [$218, $232]
        assert_eq!(compute_band_weight_bps(200_000_000, 218_000_000, 232_000_000, false).unwrap(), 10_000);
        assert_eq!(compute_band_weight_bps(225_000_000, 218_000_000, 232_000_000, false).unwrap(), 5_000);
        assert_eq!(compute_band_weight_bps(232_000_000, 218_000_000, 232_000_000, false).unwrap(), 0);
    }

    #[test]
    fn test_band_solvency_valid_and_rejected() {
        // $200 collateral, 5 SOL @ $200 = $1,000 notional (5x), band [$164, $180]
        // Worst loss = 5 * ((200 - 180) + 0.5*(180 - 164)) = 5 * (20 + 8) = $140 <= $184 (92%)
        assert!(validate_band_solvency(
            200_000_000,
            5_000_000,
            200_000_000,
            164_000_000,
            180_000_000,
            true,
            15,
            150_000
        ).is_ok());

        // Band too low [$130, $150] -> worst loss = 5 * (50 + 10) = $300 > $184 => must reject!
        assert!(validate_band_solvency(
            200_000_000,
            5_000_000,
            200_000_000,
            130_000_000,
            150_000_000,
            true,
            15,
            150_000
        ).is_err());
    }

    #[test]
    fn test_wick_survival_and_reentry_math() {
        let mut equity: u64 = 200_000_000;
        let max_qty: u64 = 5_000_000;
        let mut active_qty = max_qty;
        let mut last_price = 200_000_000;
        let band_low = 164_000_000;
        let band_high = 180_000_000;

        // Flash wick path with intermediate ticks: $200 -> $180 -> $175 -> $170 -> $166 -> $172 -> $180 -> $196
        for &p in &[
            180_000_000u64,
            175_000_000,
            170_000_000,
            166_000_000,
            172_000_000,
            180_000_000,
            196_000_000,
        ] {
            let pnl = compute_mtm_pnl(active_qty, last_price, p, true).unwrap();
            equity = ((equity as i64) + pnl).max(0) as u64;
            let (_, next_qty) =
                compute_band_target_qty(max_qty, equity, p, band_low, band_high, true, 150_000).unwrap();
            let fee = compute_rebalance_fee(active_qty, next_qty, p, 15).unwrap();
            equity = equity.saturating_sub(fee);
            active_qty = next_qty;
            last_price = p;
        }

        // Hard 5x perp liquidated at $166 -> $0; Wickless survives & recovers > $145!
        assert!(equity > 145_000_000, "Expected survival > $145, got {}", equity);
        assert_eq!(active_qty, max_qty);
    }
}
