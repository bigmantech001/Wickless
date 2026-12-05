use anchor_lang::prelude::*;

pub const CONFIG_SEED: &[u8] = b"wickless_config";
pub const MARKET_SEED: &[u8] = b"wickless_market";
pub const POSITION_SEED: &[u8] = b"wickless_position";
pub const VAULT_SEED: &[u8] = b"wickless_vault";
pub const LP_POSITION_SEED: &[u8] = b"wickless_lp";

pub const MICRO_SCALE: u128 = 1_000_000;
pub const BPS_SCALE: u128 = 10_000;
/// Maximum allowed worst-case loss relative to deposited collateral (92%).
pub const MAX_BAND_RISK_BPS: u128 = 9_200;
pub const MAX_SYMBOL_LEN: usize = 16;
/// Collateral must use 6 decimals: every amount in the program is in micro-units.
pub const COLLATERAL_DECIMALS: u8 = 6;

/// LP shares minted at market creation that belong to nobody, so the pool can never be emptied
/// and re-priced by the next depositor. 1 USDC at launch.
pub const DEAD_LP_SHARES: u64 = 1_000_000;
/// A band narrower than this (relative to the entry price) gives no meaningful protection
/// and can be farmed for rebalance fees.
pub const MIN_BAND_WIDTH_BPS: u128 = 50;

// Bounds for admin-set market parameters.
pub const MAX_REBALANCE_FEE_BPS: u16 = 100;
pub const MAX_TAKER_FEE_BPS: u16 = 100;
pub const MIN_LEVERAGE_BPS: u32 = 10_000;
pub const MAX_LEVERAGE_BPS: u32 = 500_000;
pub const MIN_LP_RESERVE_BPS: u16 = 500;
pub const MAX_LP_RESERVE_BPS: u16 = 10_000;
pub const MIN_PRICE_AGE_SECS: u32 = 5;
pub const MAX_PRICE_AGE_SECS: u32 = 3_600;
pub const MAX_CONF_BPS: u16 = 1_000;

/// Pyth Solana Receiver program: owner of every `PriceUpdateV2` account, including the
/// sponsored price feed accounts maintained by the Pyth push oracle (same on mainnet and devnet).
pub const PYTH_RECEIVER_PROGRAM_ID: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
