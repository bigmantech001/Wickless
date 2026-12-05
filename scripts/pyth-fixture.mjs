// Writes a solana-test-validator account fixture: a fully verified Pyth `PriceUpdateV2` for
// SOL/USD at its real sponsored-feed address, priced at PRICE_USD with publish_time = now.
//   node scripts/pyth-fixture.mjs <out.json> [priceUsd]
// Localnet has no Pyth publisher, so the price stays fixed; markets that use it need a
// max_price_age larger than the time since the validator started.
import { writeFileSync } from "node:fs";

const [, , out, priceUsd = "200"] = process.argv;
if (!out) {
  console.error("usage: node scripts/pyth-fixture.mjs <out.json> [priceUsd]");
  process.exit(1);
}

const ADDRESS = "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE"; // shard 0 SOL/USD feed account
const OWNER = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ"; // Pyth Solana Receiver
const FEED_ID = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";
const DISCRIMINATOR = [34, 241, 35, 99, 157, 126, 244, 205]; // sha256("account:PriceUpdateV2")[..8]

const now = BigInt(Math.floor(Date.now() / 1000));
const price = BigInt(Math.round(Number(priceUsd) * 1e8));
const conf = price / 2000n; // 0.05%

const data = Buffer.alloc(134);
Buffer.from(DISCRIMINATOR).copy(data, 0);
// write_authority (8..40) left zeroed
data[40] = 1; // VerificationLevel::Full
Buffer.from(FEED_ID, "hex").copy(data, 41);
data.writeBigInt64LE(price, 73);
data.writeBigUInt64LE(conf, 81);
data.writeInt32LE(-8, 89);
data.writeBigInt64LE(now, 93); // publish_time
data.writeBigInt64LE(now - 1n, 101); // prev_publish_time
data.writeBigInt64LE(price, 109); // ema_price
data.writeBigUInt64LE(conf, 117); // ema_conf
data.writeBigUInt64LE(0n, 125); // posted_slot

writeFileSync(
  out,
  JSON.stringify({
    pubkey: ADDRESS,
    account: {
      lamports: (134 + 128) * 6960,
      data: [data.toString("base64"), "base64"],
      owner: OWNER,
      executable: false,
      rentEpoch: 0,
      space: 134,
    },
  })
);
console.log(`Pyth SOL/USD fixture at $${priceUsd} -> ${out}`);
