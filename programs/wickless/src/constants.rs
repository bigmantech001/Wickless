pub const MARKET_SEED: &[u8] = b"wickless_market";
pub const POSITION_SEED: &[u8] = b"wickless_position";
pub const VAULT_SEED: &[u8] = b"wickless_vault";

pub const MICRO_SCALE: u128 = 1_000_000;
pub const BPS_SCALE: u128 = 10_000;
/// Maximum allowed worst-case loss relative to deposited collateral (92%).
pub const MAX_BAND_RISK_BPS: u128 = 9_200;
pub const MAX_SYMBOL_LEN: usize = 16;
