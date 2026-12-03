pub const MARKET_SEED: &[u8] = b"wickless_market";
pub const POSITION_SEED: &[u8] = b"wickless_position";
pub const VAULT_SEED: &[u8] = b"wickless_vault";
pub const LP_POOL_SEED: &[u8] = b"wickless_lp_pool";
pub const LP_POSITION_SEED: &[u8] = b"wickless_lp";

pub const MICRO_SCALE: u128 = 1_000_000;
pub const BPS_SCALE: u128 = 10_000;
/// Maximum allowed worst-case loss relative to deposited collateral (92%).
pub const MAX_BAND_RISK_BPS: u128 = 9_200;
/// LP capital that must stay in the vault after a withdrawal, as a share of open notional (20%).
pub const MIN_LP_RESERVE_BPS: u128 = 2_000;
pub const MAX_SYMBOL_LEN: usize = 16;
