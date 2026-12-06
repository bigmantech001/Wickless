// Shared helpers for the operator scripts (scripts/admin.ts, scripts/keeper.ts).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as anchor from "@coral-xyz/anchor";
import { Program, type IdlAccounts } from "@coral-xyz/anchor";
import { HermesClient } from "@pythnetwork/hermes-client";
import type { PythSolanaReceiver as PythSolanaReceiverType } from "@pythnetwork/pyth-solana-receiver";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import BN from "bn.js";
import idl from "../../app/src/idl/wickless.json";
import type { Wickless } from "../../app/src/idl/wickless";
import type { Cluster } from "../../app/src/lib/market-specs";

export type WicklessProgram = Program<Wickless>;
export type MarketAccount = IdlAccounts<Wickless>["perpMarket"];
export type PositionAccount = IdlAccounts<Wickless>["bandPosition"];
export type ConfigAccount = IdlAccounts<Wickless>["protocolConfig"];

export const PROGRAM_ID = new PublicKey(idl.address);
export const BPF_UPGRADEABLE_LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
export const MICRO = 1_000_000;
const MICRO_N = BigInt(MICRO);
/** BandPosition layout: discriminator(8) + position_id(8) + owner(32) + market(32). */
export const POSITION_MARKET_OFFSET = 48;

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

export interface ParsedArgs {
  positional: string[];
  flags: Record<string, string | true>;
}

/** `--key value`, `--key=value` and bare `--flag` (true). */
export function parseArgs(argv: string[]): ParsedArgs {
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) {
      positional.push(a);
      continue;
    }
    const eq = a.indexOf("=");
    if (eq > 0) {
      flags[a.slice(2, eq)] = a.slice(eq + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith("--")) {
      flags[a.slice(2)] = argv[++i];
    } else {
      flags[a.slice(2)] = true;
    }
  }
  return { positional, flags };
}

export function flagString(args: ParsedArgs, name: string): string | undefined {
  const v = args.flags[name];
  if (v === undefined) return undefined;
  if (v === true) throw new Error(`--${name} needs a value`);
  return v;
}

export function flagNumber(args: ParsedArgs, name: string): number | undefined {
  const v = flagString(args, name);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`--${name} must be a non-negative number`);
  return n;
}

export function expandHome(p: string): string {
  return p.startsWith("~/") ? path.join(os.homedir(), p.slice(2)) : p;
}

export function loadKeypair(p: string): Keypair {
  const file = expandHome(p);
  if (!fs.existsSync(file)) throw new Error(`Keypair not found: ${file}`);
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(file, "utf8")) as number[]));
}

const LOCAL_RPC = /\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0)(:|\/|$)/;

export function resolveUrl(args: ParsedArgs): string {
  const url = flagString(args, "url") ?? process.env.ANCHOR_PROVIDER_URL ?? "http://127.0.0.1:8999";
  if (url === "mainnet-beta" || url === "mainnet") return "https://api.mainnet-beta.solana.com";
  if (url === "devnet") return "https://api.devnet.solana.com";
  if (url === "localhost" || url === "localnet") return "http://127.0.0.1:8999";
  return url;
}

/** Same inference as app/src/lib/solana-server.ts: local URL → localnet, "mainnet" in the URL → mainnet-beta, else devnet. */
export function resolveCluster(args: ParsedArgs, url: string): Cluster {
  const explicit = flagString(args, "cluster") ?? process.env.WICKLESS_CLUSTER;
  if (explicit === "localnet" || explicit === "devnet" || explicit === "mainnet-beta") return explicit;
  if (explicit) throw new Error(`--cluster must be localnet, devnet or mainnet-beta (got ${explicit})`);
  if (LOCAL_RPC.test(url)) return "localnet";
  return /mainnet/i.test(url) ? "mainnet-beta" : "devnet";
}

export function resolveKeypairPath(args: ParsedArgs): string {
  return flagString(args, "keypair") ?? process.env.ANCHOR_WALLET ?? ".wickless-keys/authority.json";
}

export interface Env {
  url: string;
  cluster: Cluster;
  connection: Connection;
  signer: Keypair;
  program: WicklessProgram;
}

export function setup(args: ParsedArgs): Env {
  const url = resolveUrl(args);
  const cluster = resolveCluster(args, url);
  if (cluster === "mainnet-beta" && LOCAL_RPC.test(url)) throw new Error("--cluster mainnet-beta with a local RPC URL");
  const connection = new Connection(url, "confirmed");
  const signer = loadKeypair(resolveKeypairPath(args));
  const provider = new anchor.AnchorProvider(connection, new anchor.Wallet(signer), { commitment: "confirmed" });
  const program = new Program<Wickless>(idl as unknown as Wickless, provider);
  return { url, cluster, connection, signer, program };
}

export function log(msg: string) {
  console.log(`${new Date().toISOString()} ${msg}`);
}

// ---------------------------------------------------------------------------
// PDAs and units
// ---------------------------------------------------------------------------

const pda = (...seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
export const configPda = () => pda(Buffer.from("wickless_config"));
export const marketPda = (symbol: string) => pda(Buffer.from("wickless_market"), Buffer.from(symbol));
export const vaultPda = (market: PublicKey) => pda(Buffer.from("wickless_vault"), market.toBuffer());
export const lpPositionPda = (market: PublicKey, provider: PublicKey) =>
  pda(Buffer.from("wickless_lp"), market.toBuffer(), provider.toBuffer());
export const programDataPda = () =>
  PublicKey.findProgramAddressSync([PROGRAM_ID.toBuffer()], BPF_UPGRADEABLE_LOADER)[0];

export const big = (v: { toString(): string }) => BigInt(v.toString());
export const toUi = (v: { toString(): string } | bigint) => Number(v.toString()) / MICRO;
export const toMicro = (v: number) => new BN(Math.round(v * MICRO).toString());
export const isPyth = (m: MarketAccount) => "pyth" in m.oracleSource;
export const nowSecs = () => Math.floor(Date.now() / 1000);

export function usd(v: number, digits = 2): string {
  return `$${v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function feedIdBytes(hex: string): number[] {
  const clean = hex.replace(/^0x/, "");
  if (!/^[0-9a-fA-F]{64}$/.test(clean)) throw new Error(`Invalid Pyth feed id: ${hex}`);
  return Array.from(Buffer.from(clean, "hex"));
}

export const feedIdHex = (bytes: number[]) => Buffer.from(bytes).toString("hex");

// ---------------------------------------------------------------------------
// Program math mirrors (programs/wickless/src/math.rs), in micro units
// ---------------------------------------------------------------------------

export function bandWeightBps(price: bigint, low: bigint, high: bigint, isLong: boolean): number {
  if (low <= BigInt(0) || high <= low) return 0;
  const width = high - low;
  if (isLong) {
    if (price >= high) return 10_000;
    if (price <= low) return 0;
    return Number(((price - low) * BigInt(10_000)) / width);
  }
  if (price <= low) return 10_000;
  if (price >= high) return 0;
  return Number(((high - price) * BigInt(10_000)) / width);
}

const notional = (qty: bigint, price: bigint) => (qty * price) / MICRO_N;

export function lpValueMicro(m: MarketAccount, price: bigint): bigint {
  const unsettled =
    notional(big(m.totalLongQty), price) - big(m.longSettledNotional) +
    (big(m.shortSettledNotional) - notional(big(m.totalShortQty), price));
  const cash = big(m.totalLpCollateral) + big(m.totalOpenCollateral);
  let value = cash - big(m.totalOpenEquity) - unsettled;
  if (value > cash) value = cash;
  return value > BigInt(0) ? value : BigInt(0);
}

export function reserveRequiredMicro(m: MarketAccount, price: bigint): bigint {
  const longMax = big(m.totalLongMaxQty);
  const shortMax = big(m.totalShortMaxQty);
  const side = longMax > shortMax ? longMax : shortMax;
  return (notional(side, price) * BigInt(m.minLpReserveBps)) / BigInt(10_000);
}

/** Equity a position would have at `price` (floored at zero), like apply_pnl(equity, mtm_pnl). */
export function equityAtMicro(p: PositionAccount, price: bigint): bigint {
  const qty = big(p.activeBaseQty);
  const last = big(p.lastMarkPrice);
  const pnl = p.isLong ? (qty * (price - last)) / MICRO_N : (qty * (last - price)) / MICRO_N;
  const eq = big(p.equity) + pnl;
  return eq > BigInt(0) ? eq : BigInt(0);
}

// ---------------------------------------------------------------------------
// Pyth
// ---------------------------------------------------------------------------

export interface PythPrice {
  /** Micro units (1e6). */
  price: bigint;
  conf: bigint;
  publishTime: number;
}

/** Parses a fully verified PriceUpdateV2 account (same checks as programs/wickless/src/oracle.rs). */
export function readPythPrice(data: Buffer | null | undefined, feedId: number[]): PythPrice | null {
  if (!data || data.length < 134 || data[40] !== 1) return null;
  if (!Buffer.from(feedId).equals(data.subarray(41, 73))) return null;
  const raw = data.readBigInt64LE(73);
  const conf = data.readBigUInt64LE(81);
  const expo = data.readInt32LE(89);
  if (raw <= BigInt(0)) return null;
  const scale = (v: bigint) => {
    const shift = expo + 6;
    return shift >= 0 ? v * BigInt(10) ** BigInt(shift) : v / BigInt(10) ** BigInt(-shift);
  };
  return { price: scale(raw), conf: scale(conf), publishTime: Number(data.readBigInt64LE(93)) };
}

export const HERMES_URL = process.env.HERMES_URL || "https://hermes.pyth.network";
/**
 * The public Hermes endpoint answers price-update requests with 401 without credentials (seen
 * 2026-12). Set HERMES_API_KEY (sent as a Bearer token), or point HERMES_URL at a provider's
 * Hermes endpoint that carries its own token.
 */
const HERMES_HEADERS: Record<string, string> = process.env.HERMES_API_KEY
  ? { Authorization: `Bearer ${process.env.HERMES_API_KEY}` }
  : {};

/**
 * Loads @pythnetwork/pyth-solana-receiver lazily: only the push path needs it, and it is heavy.
 * Its jito-ts dependency pins @solana/web3.js 1.77, which doesn't load; the root package.json
 * overrides that to the project's web3.js.
 */
async function loadPythReceiver() {
  return import("@pythnetwork/pyth-solana-receiver");
}

/**
 * Pushes the latest Hermes prices for `feedIdsHex` into the sponsored price feed accounts (shard 0)
 * through the Pyth push oracle. Posting verifies the Wormhole VAA, so this takes several
 * transactions; they are sent in order. Returns the signatures.
 */
export async function pushPythUpdates(
  connection: Connection,
  payer: Keypair,
  feedIdsHex: string[],
  priorityFeeMicroLamports: number
): Promise<string[]> {
  if (feedIdsHex.length === 0) return [];
  const hermes = new HermesClient(HERMES_URL, { headers: HERMES_HEADERS });
  let update;
  try {
    update = await hermes.getLatestPriceUpdates(
      feedIdsHex.map((id) => `0x${id.replace(/^0x/, "")}`),
      { encoding: "base64" }
    );
  } catch (err) {
    if (/\b401\b|unauthorized/i.test(String(err))) {
      throw new Error(`Hermes at ${HERMES_URL} refused the request (401): set HERMES_API_KEY or HERMES_URL to an authorized endpoint`);
    }
    throw err;
  }
  const { PythSolanaReceiver } = await loadPythReceiver();
  const receiver = new PythSolanaReceiver({
    connection,
    // The receiver bundles its own @coral-xyz/anchor; its Wallet has the same shape.
    wallet: new anchor.Wallet(payer) as unknown as ConstructorParameters<typeof PythSolanaReceiverType>[0]["wallet"],
  });
  const builder = receiver.newTransactionBuilder({ closeUpdateAccounts: true });
  await builder.addUpdatePriceFeed(update.binary.data, 0);
  const txs = await builder.buildVersionedTransactions({
    computeUnitPriceMicroLamports: priorityFeeMicroLamports,
    tightComputeBudget: true,
  });
  const sigs: string[] = [];
  for (const { tx, signers } of txs) {
    tx.sign([payer, ...signers]);
    const sig = await connection.sendRawTransaction(tx.serialize(), { maxRetries: 5 });
    const latest = await connection.getLatestBlockhash("confirmed");
    const res = await connection.confirmTransaction(
      { signature: sig, blockhash: tx.message.recentBlockhash, lastValidBlockHeight: latest.lastValidBlockHeight },
      "confirmed"
    );
    if (res.value.err) throw new Error(`Pyth update tx ${sig} failed: ${JSON.stringify(res.value.err)}`);
    sigs.push(sig);
  }
  return sigs;
}

// ---------------------------------------------------------------------------
// Transactions
// ---------------------------------------------------------------------------

/** Sends instructions in one legacy transaction with a compute budget, signed by `payer`. */
export async function sendIxs(
  connection: Connection,
  payer: Keypair,
  ixs: TransactionInstruction[],
  opts: { computeUnits?: number; priorityFeeMicroLamports?: number } = {}
): Promise<string> {
  const budget: TransactionInstruction[] = [];
  if (opts.computeUnits) budget.push(ComputeBudgetProgram.setComputeUnitLimit({ units: opts.computeUnits }));
  if (opts.priorityFeeMicroLamports && opts.priorityFeeMicroLamports > 0) {
    budget.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: opts.priorityFeeMicroLamports }));
  }
  const latest = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: payer.publicKey, ...latest }).add(...budget, ...ixs);
  tx.sign(payer);
  const sig = await connection.sendRawTransaction(tx.serialize(), { maxRetries: 5 });
  const res = await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
  if (res.value.err) {
    const landed = await connection.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    throw new TxError(`tx ${sig} failed: ${JSON.stringify(res.value.err)}`, landed?.meta?.logMessages ?? []);
  }
  return sig;
}

export class TxError extends Error {
  constructor(message: string, public readonly logs: string[]) {
    super(message);
  }
}

/** One-line reason from an error thrown by web3.js / anchor / sendIxs. */
export function errorReason(err: unknown): string {
  const logs: string[] =
    (err as { logs?: string[] })?.logs ?? (err as { transactionLogs?: string[] })?.transactionLogs ?? [];
  for (const line of logs) {
    const m = line.match(/Error Message: (.+?)\.?$/);
    if (m) return m[1];
  }
  const msg = err instanceof Error ? err.message : String(err);
  const m = msg.match(/Error Message: (.+?)\.?(\n|$)/);
  return (m ? m[1] : msg.split("\n")[0]).slice(0, 240);
}

/** Refuses to run a mutating mainnet command unless --yes was passed. */
export function requireConfirmation(args: ParsedArgs, cluster: Cluster, summary: string[]) {
  if (cluster !== "mainnet-beta") return;
  console.log("\nMainnet action:\n" + summary.map((l) => `  ${l}`).join("\n"));
  if (args.flags.yes !== true) {
    console.log("\nNothing sent. Re-run with --yes to execute on mainnet-beta.");
    process.exit(1);
  }
}

/** An RPC URL for logs: provider keys in the query string are dropped. */
export function displayUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + (u.pathname === "/" ? "" : u.pathname);
  } catch {
    return url;
  }
}
