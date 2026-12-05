//! Minimal, dependency-free reader for Pyth pull-oracle `PriceUpdateV2` accounts.
//!
//! Layout (Borsh, owned by the Pyth Solana Receiver program):
//!   discriminator [8] | write_authority Pubkey [32] | verification_level enum
//!   (Partial { num_signatures: u8 } = 0x00 nn, Full = 0x01) | PriceFeedMessage:
//!   feed_id [32] | price i64 | conf u64 | exponent i32 | publish_time i64 |
//!   prev_publish_time i64 | ema_price i64 | ema_conf u64 | posted_slot u64

use anchor_lang::prelude::*;

use crate::constants::{BPS_SCALE, PYTH_RECEIVER_PROGRAM_ID};
use crate::errors::WicklessError;

/// sha256("account:PriceUpdateV2")[..8]
pub const PRICE_UPDATE_V2_DISCRIMINATOR: [u8; 8] = [34, 241, 35, 99, 157, 126, 244, 205];

const VERIFICATION_LEVEL_OFFSET: usize = 8 + 32;
const PRICE_FEED_MESSAGE_LEN: usize = 32 + 8 + 8 + 4 + 8 + 8 + 8 + 8;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct OraclePrice {
    /// Price in 6-decimal USD.
    pub price: u64,
    /// Confidence interval in 6-decimal USD.
    pub conf: u64,
    pub publish_time: i64,
}

/// Reads a fully verified price for `feed_id` from a Pyth `PriceUpdateV2` account.
pub fn read_pyth_price(oracle: &AccountInfo, feed_id: &[u8; 32]) -> Result<OraclePrice> {
    require_keys_eq!(*oracle.owner, PYTH_RECEIVER_PROGRAM_ID, WicklessError::OracleMismatch);
    let data = oracle.try_borrow_data()?;
    parse_price_update(&data, feed_id)
}

pub fn parse_price_update(data: &[u8], feed_id: &[u8; 32]) -> Result<OraclePrice> {
    require!(
        data.len() > VERIFICATION_LEVEL_OFFSET && data[..8] == PRICE_UPDATE_V2_DISCRIMINATOR,
        WicklessError::OracleInvalid
    );
    let msg = match data[VERIFICATION_LEVEL_OFFSET] {
        1 => VERIFICATION_LEVEL_OFFSET + 1,
        0 => return err!(WicklessError::OracleNotVerified),
        _ => return err!(WicklessError::OracleInvalid),
    };
    require!(data.len() >= msg + PRICE_FEED_MESSAGE_LEN, WicklessError::OracleInvalid);
    require!(&data[msg..msg + 32] == feed_id, WicklessError::OracleMismatch);

    let i64_at = |o: usize| i64::from_le_bytes(data[o..o + 8].try_into().unwrap());
    let u64_at = |o: usize| u64::from_le_bytes(data[o..o + 8].try_into().unwrap());
    let raw_price = i64_at(msg + 32);
    let raw_conf = u64_at(msg + 40);
    let exponent = i32::from_le_bytes(data[msg + 48..msg + 52].try_into().unwrap());
    let publish_time = i64_at(msg + 52);

    require!(raw_price > 0, WicklessError::InvalidPrice);
    Ok(OraclePrice {
        price: scale_to_micro(raw_price as u128, exponent)?,
        conf: scale_to_micro(raw_conf as u128, exponent)?,
        publish_time,
    })
}

/// Converts `value * 10^exponent` into 6-decimal units, rounding down.
pub fn scale_to_micro(value: u128, exponent: i32) -> Result<u64> {
    require!((-18..=6).contains(&exponent), WicklessError::OracleInvalid);
    let shift = exponent + 6;
    let scaled = if shift >= 0 {
        value
            .checked_mul(10u128.pow(shift as u32))
            .ok_or(WicklessError::MathOverflow)?
    } else {
        value / 10u128.pow((-shift) as u32)
    };
    u64::try_from(scaled).map_err(|_| error!(WicklessError::MathOverflow))
}

/// True when the confidence interval is within `max_conf_bps` of the price.
pub fn confidence_ok(p: &OraclePrice, max_conf_bps: u16) -> bool {
    (p.conf as u128) * BPS_SCALE <= (p.price as u128) * (max_conf_bps as u128)
}

#[cfg(test)]
mod tests {
    use super::*;
    use anchor_lang::solana_program::hash::hash;

    /// Mainnet SOL/USD sponsored feed account 7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE,
    /// fetched 2026-12-04: price 6,791,416,724e-8, conf 3,667,376e-8.
    const SOL_USD_ACCOUNT_B64: &str = "IvEjY51+9M1gMUcENA3t3zcf1CRyFI8kjp0abRpesqw6zYt/1dayQwHvDYtv2izrpB2hXUCV0do5Kg0vjtDGx7wPTPrIwoC1bZTLzJQBAAAAsPU3AAAAAAD4////6ycSawAAAADqJxJrAAAAAD78sZkBAAAAXeowAAAAAACwoXEcAAAAAAA=";
    const SOL_USD_FEED: &str = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

    fn decode_b64(s: &str) -> Vec<u8> {
        const T: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut out = Vec::new();
        let (mut buf, mut bits) = (0u32, 0u32);
        for c in s.bytes().filter(|&c| c != b'=') {
            buf = (buf << 6) | T.iter().position(|&t| t == c).unwrap() as u32;
            bits += 6;
            if bits >= 8 {
                bits -= 8;
                out.push((buf >> bits) as u8);
            }
        }
        out
    }

    fn feed(hex: &str) -> [u8; 32] {
        let mut f = [0u8; 32];
        for (i, b) in f.iter_mut().enumerate() {
            *b = u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).unwrap();
        }
        f
    }

    #[test]
    fn test_discriminator_matches_anchor_account_name() {
        assert_eq!(hash(b"account:PriceUpdateV2").to_bytes()[..8], PRICE_UPDATE_V2_DISCRIMINATOR);
    }

    #[test]
    fn test_parses_real_mainnet_sol_usd_account() {
        let data = decode_b64(SOL_USD_ACCOUNT_B64);
        assert_eq!(data.len(), 134);
        let p = parse_price_update(&data, &feed(SOL_USD_FEED)).unwrap();
        assert_eq!(p.price, 67_914_167); // $67.914167
        assert_eq!(p.conf, 36_673);
        assert!(p.publish_time > 1_700_000_000);
        assert!(confidence_ok(&p, 10)); // 0.054% < 0.10%
        assert!(!confidence_ok(&p, 5));
    }

    #[test]
    fn test_rejects_wrong_feed_partial_verification_and_garbage() {
        let data = decode_b64(SOL_USD_ACCOUNT_B64);
        let btc = feed("e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43");
        assert!(parse_price_update(&data, &btc).is_err());

        let mut partial = data.clone();
        partial[VERIFICATION_LEVEL_OFFSET] = 0;
        assert!(parse_price_update(&partial, &feed(SOL_USD_FEED)).is_err());

        let mut bad_disc = data.clone();
        bad_disc[0] ^= 1;
        assert!(parse_price_update(&bad_disc, &feed(SOL_USD_FEED)).is_err());
        assert!(parse_price_update(&data[..100], &feed(SOL_USD_FEED)).is_err());

        let mut negative = data.clone();
        let price_at = VERIFICATION_LEVEL_OFFSET + 1 + 32;
        negative[price_at..price_at + 8].copy_from_slice(&(-5i64).to_le_bytes());
        assert!(parse_price_update(&negative, &feed(SOL_USD_FEED)).is_err());
    }

    #[test]
    fn test_scale_to_micro() {
        assert_eq!(scale_to_micro(6_791_416_724, -8).unwrap(), 67_914_167);
        assert_eq!(scale_to_micro(12, 0).unwrap(), 12_000_000);
        assert_eq!(scale_to_micro(5, -6).unwrap(), 5);
        assert!(scale_to_micro(1, 7).is_err());
        assert!(scale_to_micro(1, -19).is_err());
    }
}
