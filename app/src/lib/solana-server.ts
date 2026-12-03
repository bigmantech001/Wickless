import fs from "node:fs";
import path from "node:path";
import * as anchor from "@coral-xyz/anchor";
import { Program, type IdlAccounts } from "@coral-xyz/anchor";
import {
  AccountLayout,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createMint,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  Transaction,
  VersionedTransaction,
  sendAndConfirmTransaction,
  type AccountInfo,
  type TransactionInstruction,
} from "@solana/web3.js";
import BN from "bn.js";
import wicklessIdl from "../idl/wickless.json";
import type { Wickless } from "../idl/wickless";
import { computeBandWeightPct, formatUsd, validateBandPreview } from "./band-math";
import { RequestError, reasonFromLogs } from "./errors";
import type {
  BandPositionView,
  LpPositionView,
  PerpMarketView,
  WalletMode,
  WickReplayResult,
  WickReplayTick,
  WicklessOverview,
} from "./types";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const RPC_URL = process.env.SOLANA_RPC_URL || "http://127.0.0.1:8899";
const IS_LOCAL_RPC = /\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0)(:|\/|$)/.test(RPC_URL);
const ROOT_DIR = fs.existsSync(path.join(process.cwd(), "Anchor.toml"))
  ? process.cwd()
  : path.resolve(process.cwd(), "..");
const KEYS_DIR = path.join(ROOT_DIR, ".wickless-keys");
const AUTHORITY_PATH = path.join(KEYS_DIR, "authority.json");
const TRADER_PATH = path.join(KEYS_DIR, "trader.json");
const CONFIG_PATH = path.join(KEYS_DIR, "localnet-config.json");

const MICRO = 1_000_000;
/** Mirrors MIN_LP_RESERVE_BPS in programs/wickless/src/constants.rs. */
const LP_RESERVE_BPS = BigInt(2_000);
const LP_RESERVE_FRACTION = Number(LP_RESERVE_BPS) / 10_000;
/** BandPosition layout: discriminator(8) + position_id(8) + owner(32) + market(32). */
const POSITION_OWNER_OFFSET = 16;
const POSITION_MARKET_OFFSET = 48;

export const WICKLESS_PROGRAM_ID = new PublicKey(wicklessIdl.address);

const DEFAULT_MARKETS = [
  { symbol: "SOL-PERP", price: 200, feeBps: 15, maxLevBps: 150_000, lpUsdc: 120_000 },
  { symbol: "BTC-PERP", price: 98_000, feeBps: 10, maxLevBps: 200_000, lpUsdc: 250_000 },
  { symbol: "JUP-PERP", price: 1.2, feeBps: 20, maxLevBps: 120_000, lpUsdc: 60_000 },
];

/** Replay and integration-test markets are kept out of the trading UI. */
function isHiddenMarket(symbol: string) {
  return symbol === "WICK-DEMO" || symbol.startsWith("SOL-W");
}

type WicklessProgram = Program<Wickless>;
type MarketAccount = IdlAccounts<Wickless>["perpMarket"];
type PositionAccount = IdlAccounts<Wickless>["bandPosition"];
type LpPoolAccount = IdlAccounts<Wickless>["lpPool"];

// ---------------------------------------------------------------------------
// Keys, connection, program
// ---------------------------------------------------------------------------

function ensureKeysDir() {
  if (!fs.existsSync(KEYS_DIR)) fs.mkdirSync(KEYS_DIR, { recursive: true });
}

function loadOrCreateKeypair(filePath: string): Keypair {
  ensureKeysDir();
  if (fs.existsSync(filePath)) {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as number[];
    return Keypair.fromSecretKey(Uint8Array.from(raw));
  }
  const kp = Keypair.generate();
  fs.writeFileSync(filePath, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

let cachedKeys: { authority: Keypair; trader: Keypair } | null = null;

/** `authority` owns markets, the oracle and the USDC mint; `trader` is the demo account and keeper. */
export function getServerKeypairs() {
  cachedKeys ??= {
    authority: loadOrCreateKeypair(AUTHORITY_PATH),
    trader: loadOrCreateKeypair(TRADER_PATH),
  };
  return cachedKeys;
}

function readConfig(): { usdcMint: string } | null {
  if (!fs.existsSync(CONFIG_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8")) as { usdcMint: string };
  } catch {
    return null;
  }
}

function writeConfig(usdcMint: string) {
  ensureKeysDir();
  fs.writeFileSync(CONFIG_PATH, JSON.stringify({ usdcMint }, null, 2));
}

function configuredMint(): PublicKey | null {
  const cfg = readConfig();
  if (!cfg) return null;
  try {
    return new PublicKey(cfg.usdcMint);
  } catch {
    return null;
  }
}

function requireMint(): PublicKey {
  const mint = configuredMint();
  if (!mint) throw new RequestError("Wickless localnet is not initialized yet", 503);
  return mint;
}

let cachedConnection: Connection | null = null;

export function getConnection() {
  cachedConnection ??= new Connection(RPC_URL, "confirmed");
  return cachedConnection;
}

function getProgram(signer: Keypair): WicklessProgram {
  const provider = new anchor.AnchorProvider(getConnection(), new anchor.Wallet(signer), {
    commitment: "confirmed",
  });
  return new Program<Wickless>(wicklessIdl as unknown as Wickless, provider);
}

// ---------------------------------------------------------------------------
// PDAs and unit helpers
// ---------------------------------------------------------------------------

export function marketPda(symbol: string) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("wickless_market"), Buffer.from(symbol)],
    WICKLESS_PROGRAM_ID
  )[0];
}

export function vaultPda(market: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("wickless_vault"), market.toBuffer()],
    WICKLESS_PROGRAM_ID
  )[0];
}

export function positionPda(market: PublicKey, owner: PublicKey, positionId: number) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("wickless_position"),
      market.toBuffer(),
      owner.toBuffer(),
      new BN(positionId).toArrayLike(Buffer, "le", 8),
    ],
    WICKLESS_PROGRAM_ID
  )[0];
}

export function lpPoolPda(market: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("wickless_lp_pool"), market.toBuffer()],
    WICKLESS_PROGRAM_ID
  )[0];
}

export function lpPositionPda(market: PublicKey, provider: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("wickless_lp"), market.toBuffer(), provider.toBuffer()],
    WICKLESS_PROGRAM_ID
  )[0];
}

const toUi = (v: { toString(): string }) => Number(v.toString()) / MICRO;
const toMicro = (v: number) => new BN(Math.round(v * MICRO).toString());
const toMicroFloor = (v: number) => new BN(Math.floor(v * MICRO).toString());
const big = (v: { toString(): string }) => BigInt(v.toString());

function decodeTokenAmount(info: AccountInfo<Buffer> | null): number {
  return info ? Number(AccountLayout.decode(info.data).amount) / MICRO : 0;
}

async function getUsdcBalance(owner: PublicKey, mint: PublicKey | null): Promise<number> {
  if (!mint) return 0;
  const info = await getConnection().getAccountInfo(getAssociatedTokenAddressSync(mint, owner));
  return decodeTokenAmount(info);
}

function createAtaIx(owner: PublicKey, mint: PublicKey) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  return {
    ata,
    ix: createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, mint),
  };
}
