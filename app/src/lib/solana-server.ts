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

// ---------------------------------------------------------------------------
// Funding and seeding
// ---------------------------------------------------------------------------

/** Airdrops `topUpSol` when the balance is under `minSol`. Returns SOL airdropped. */
async function ensureSol(pubkey: PublicKey, minSol: number, topUpSol: number): Promise<number> {
  const connection = getConnection();
  if ((await connection.getBalance(pubkey)) >= minSol * LAMPORTS_PER_SOL) return 0;
  try {
    const latest = await connection.getLatestBlockhash("confirmed");
    const signature = await connection.requestAirdrop(pubkey, topUpSol * LAMPORTS_PER_SOL);
    await connection.confirmTransaction({ signature, ...latest }, "confirmed");
    return topUpSol;
  } catch (err) {
    if (IS_LOCAL_RPC) throw err;
    console.warn(`Airdrop to ${pubkey.toBase58()} failed on ${RPC_URL}:`, err);
    return 0;
  }
}

async function mintUsdc(authority: Keypair, mint: PublicKey, owner: PublicKey, amountUsdc: number) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(authority.publicKey, ata, owner, mint),
    createMintToInstruction(mint, ata, authority.publicKey, BigInt(Math.round(amountUsdc * MICRO)))
  );
  await sendAndConfirmTransaction(getConnection(), tx, [authority], { commitment: "confirmed" });
  return ata;
}

let seedPromise: Promise<void> | null = null;

/** Idempotently creates the USDC mint, default markets, their LP pools and a starter position. */
export function ensureSeeded(): Promise<void> {
  seedPromise ??= seed().finally(() => {
    seedPromise = null;
  });
  return seedPromise;
}

async function seed() {
  const connection = getConnection();
  const { authority, trader } = getServerKeypairs();
  const marketKeys = DEFAULT_MARKETS.map((m) => marketPda(m.symbol));
  const poolKeys = marketKeys.map(lpPoolPda);
  const mintKey = configuredMint();

  const infos = await connection.getMultipleAccountsInfo([
    ...marketKeys,
    ...poolKeys,
    ...(mintKey ? [mintKey] : []),
  ]);
  if (mintKey && infos.every(Boolean)) return;

  const marketInfos = infos.slice(0, marketKeys.length);
  const poolInfos = infos.slice(marketKeys.length, marketKeys.length * 2);
  const mintInfo = mintKey ? infos[marketKeys.length * 2] : null;
  const program = getProgram(authority);

  await ensureSol(authority.publicKey, 10, 20);
  await ensureSol(trader.publicKey, 5, 20);

  let usdcMint: PublicKey;
  let freshMint = false;
  if (mintKey && mintInfo) {
    usdcMint = mintKey;
  } else {
    const existing = marketInfos.findIndex(Boolean);
    if (existing >= 0) {
      // Config was lost but markets survive: recover their collateral mint.
      usdcMint = (await program.account.perpMarket.fetch(marketKeys[existing])).collateralMint;
    } else {
      usdcMint = await createMint(connection, authority, authority.publicKey, null, 6);
      freshMint = true;
    }
    writeConfig(usdcMint.toBase58());
  }

  const authUsdc = getAssociatedTokenAddressSync(usdcMint, authority.publicKey);
  if (freshMint) {
    await mintUsdc(authority, usdcMint, authority.publicKey, 2_000_000);
    await mintUsdc(authority, usdcMint, trader.publicKey, 25_000);
  }

  for (const [i, m] of DEFAULT_MARKETS.entries()) {
    if (marketInfos[i]) continue;
    await program.methods
      .initializeMarket(m.symbol, toMicro(m.price), m.feeBps, m.maxLevBps, toMicro(m.lpUsdc))
      .accountsStrict({
        authority: authority.publicKey,
        market: marketKeys[i],
        collateralMint: usdcMint,
        vault: vaultPda(marketKeys[i]),
        authorityCollateral: authUsdc,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .rpc({ commitment: "confirmed" });
  }

  for (const [i, market] of marketKeys.entries()) {
    if (poolInfos[i]) continue;
    await program.methods
      .initializeLpPool()
      .accountsStrict({
        authority: authority.publicKey,
        market,
        lpPool: poolKeys[i],
        authorityLpPosition: lpPositionPda(market, authority.publicKey),
        systemProgram: SystemProgram.programId,
      })
      .rpc({ commitment: "confirmed" });
  }

  // One starter SOL-PERP long so the demo terminal has something to inspect.
  const solMarket = marketKeys[0];
  const starter = positionPda(solMarket, trader.publicKey, 1);
  if (!(await connection.getAccountInfo(starter))) {
    await getProgram(trader)
      .methods.openBandPosition(
        new BN(1),
        toMicro(500),
        toMicro(12.5), // 5x: $2,500 notional = 12.5 SOL @ $200
        true,
        toMicro(164),
        toMicro(180)
      )
      .accountsStrict({
        owner: trader.publicKey,
        market: solMarket,
        vault: vaultPda(solMarket),
        ownerCollateral: getAssociatedTokenAddressSync(usdcMint, trader.publicKey),
        position: starter,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc({ commitment: "confirmed" });
  }
}

// ---------------------------------------------------------------------------
// Overview (read model)
// ---------------------------------------------------------------------------

function resolveActor(wallet?: PublicKey): {
  owner: PublicKey;
  signer: Keypair | null;
  mode: WalletMode;
} {
  const { trader } = getServerKeypairs();
  if (!wallet || wallet.equals(trader.publicKey)) {
    return { owner: trader.publicKey, signer: trader, mode: "demo" };
  }
  return { owner: wallet, signer: null, mode: "wallet" };
}

function buildMarketView(
  address: PublicKey,
  a: MarketAccount,
  pool: LpPoolAccount | undefined,
  vaultInfo: AccountInfo<Buffer> | null
): PerpMarketView {
  const markPrice = toUi(a.markPrice);
  const totalLp = toUi(a.totalLpCollateral);
  const longQty = toUi(a.totalLongQty);
  const shortQty = toUi(a.totalShortQty);
  const openNotional = (longQty + shortQty) * markPrice;
  const reserve = openNotional * LP_RESERVE_FRACTION;
  const vaultUsdc = decodeTokenAmount(vaultInfo);
  const totalShares = pool ? toUi(pool.totalShares) : 0;

  return {
    address: address.toBase58(),
    symbol: a.symbol,
    markPrice,
    lastUpdateTs: Number(a.lastUpdateTs.toString()),
    totalLpCollateral: totalLp,
    totalLongQty: longQty,
    totalShortQty: shortQty,
    totalPositions: Number(a.totalPositions.toString()),
    rebalanceCount: Number(a.rebalanceCount.toString()),
    wickSavesCount: Number(a.wickSavesCount.toString()),
    rebalanceFeeBps: a.rebalanceFeeBps,
    maxLeverage: a.maxLeverageBps / 10_000,
    vaultUsdc,
    lpPoolInitialized: Boolean(pool),
    totalLpShares: totalShares,
    lpSharePrice: totalShares > 0 ? totalLp / totalShares : 1,
    openNotional,
    lpReserveRequired: reserve,
    lpWithdrawable: Math.max(0, Math.min(totalLp - reserve, vaultUsdc)),
    utilizationPct: totalLp > 0 ? (openNotional / totalLp) * 100 : 0,
  };
}

function buildPositionView(
  address: PublicKey,
  a: PositionAccount,
  m: PerpMarketView
): BandPositionView {
  const entryPrice = toUi(a.entryPrice);
  const lastMark = toUi(a.lastMarkPrice);
  const activeQty = toUi(a.activeBaseQty);
  const maxQty = toUi(a.maxBaseQty);
  const storedEquity = toUi(a.equity);
  const collateralDeposited = toUi(a.collateralDeposited);
  const bandLow = toUi(a.bandLow);
  const bandHigh = toUi(a.bandHigh);
  const isLong = a.isLong;
  const isOpen = a.isOpen;

  const unrealized = isLong
    ? activeQty * (m.markPrice - lastMark)
    : activeQty * (lastMark - m.markPrice);
  const liveEquity = isOpen ? Math.max(0, storedEquity + unrealized) : 0;
  // Closed positions keep their settled payout in `equity`.
  const settledPayout = isOpen ? null : storedEquity;

  const { hardLiqPrice } = validateBandPreview({
    collateralUsdc: collateralDeposited,
    maxBaseQty: maxQty,
    entryPrice,
    bandLow,
    bandHigh,
    isLong,
    rebalanceFeeBps: m.rebalanceFeeBps,
  });

  return {
    address: address.toBase58(),
    positionId: Number(a.positionId.toString()),
    owner: a.owner.toBase58(),
    market: m.address,
    symbol: m.symbol,
    isLong,
    collateralDeposited,
    storedEquity,
    liveEquity,
    unrealizedPnl: isOpen ? liveEquity - collateralDeposited : 0,
    settledPayout,
    realizedPnl: settledPayout === null ? null : settledPayout - collateralDeposited,
    maxBaseQty: maxQty,
    activeBaseQty: activeQty,
    currentWeightPct: isOpen ? computeBandWeightPct(m.markPrice, bandLow, bandHigh, isLong) : 0,
    exposurePct: isOpen && maxQty > 0 ? (activeQty / maxQty) * 100 : 0,
    minWeightPctSeen: a.minWeightBpsSeen / 100,
    entryPrice,
    lastMarkPrice: lastMark,
    currentMarkPrice: m.markPrice,
    bandLow,
    bandHigh,
    hardPerpLiqPrice: hardLiqPrice,
    rebalanceFeesPaid: toUi(a.rebalanceFeesPaid),
    rebalanceTicks: a.rebalanceTicks,
    isOpen,
  };
}

export async function getOverview(wallet?: PublicKey): Promise<WicklessOverview> {
  const { trader } = getServerKeypairs();
  const { owner, mode } = resolveActor(wallet);
  const connection = getConnection();
  const base = {
    rpcUrl: RPC_URL,
    programId: WICKLESS_PROGRAM_ID.toBase58(),
    walletMode: mode,
    walletAddress: owner.toBase58(),
    demoTraderAddress: trader.publicKey.toBase58(),
  };

  try {
    const slot = await connection.getSlot("confirmed");
    await ensureSeeded();
    const program = getProgram(trader);
    const usdcMint = configuredMint();

    const [lamports, walletUsdc, rawMarkets, rawPools, rawPositions] = await Promise.all([
      connection.getBalance(owner),
      getUsdcBalance(owner, usdcMint),
      program.account.perpMarket.all(),
      program.account.lpPool.all(),
      program.account.bandPosition.all([
        { memcmp: { offset: POSITION_OWNER_OFFSET, bytes: owner.toBase58() } },
      ]),
    ]);

    const visible = rawMarkets.filter((r) => !isHiddenMarket(r.account.symbol));
    const [vaultInfos, lpAccounts] = await Promise.all([
      connection.getMultipleAccountsInfo(visible.map((r) => r.account.vault)),
      program.account.lpPosition.fetchMultiple(
        visible.map((r) => lpPositionPda(r.publicKey, owner))
      ),
    ]);
    const poolByMarket = new Map(rawPools.map((p) => [p.account.market.toBase58(), p.account]));

    const marketViews = visible.map((r, i) =>
      buildMarketView(r.publicKey, r.account, poolByMarket.get(r.publicKey.toBase58()), vaultInfos[i])
    );
    const marketMap = new Map(marketViews.map((m) => [m.address, m]));

    const positions = rawPositions
      .filter((r) => marketMap.has(r.account.market.toBase58()))
      .map((r) => buildPositionView(r.publicKey, r.account, marketMap.get(r.account.market.toBase58())!))
      .sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || b.positionId - a.positionId);

    const lpPositions: LpPositionView[] = lpAccounts.flatMap((acc, i) => {
      if (!acc || (acc.shares.isZero() && acc.totalDeposited.isZero())) return [];
      const m = marketViews[i];
      const shares = toUi(acc.shares);
      const valueUsdc = shares * m.lpSharePrice;
      const totalDeposited = toUi(acc.totalDeposited);
      const totalWithdrawn = toUi(acc.totalWithdrawn);
      return [
        {
          address: lpPositionPda(visible[i].publicKey, owner).toBase58(),
          market: m.address,
          symbol: m.symbol,
          shares,
          valueUsdc,
          totalDeposited,
          totalWithdrawn,
          pnlUsdc: valueUsdc + totalWithdrawn - totalDeposited,
        },
      ];
    });

    return {
      ...base,
      online: true,
      slot,
      usdcMint: usdcMint?.toBase58() ?? null,
      walletUsdc,
      walletSol: lamports / LAMPORTS_PER_SOL,
      markets: marketViews.sort((a, b) => a.symbol.localeCompare(b.symbol)),
      positions,
      lpPositions,
    };
  } catch (err) {
    console.error("Wickless overview error:", err);
    return {
      ...base,
      online: false,
      error: err instanceof Error ? err.message.split("\n")[0] : String(err),
      slot: 0,
      usdcMint: null,
      walletUsdc: 0,
      walletSol: 0,
      markets: [],
      positions: [],
      lpPositions: [],
    };
  }
}

// ---------------------------------------------------------------------------
// Transaction execution: demo signer vs. connected wallet
// ---------------------------------------------------------------------------

export interface ExecutionResult {
  mode: WalletMode;
  computeUnits: number;
  /** Set when the server signed and landed the transaction (demo mode). */
  signature?: string;
  /** Base64 unsigned transaction for the wallet to sign (wallet mode). */
  transaction?: string;
}

async function simulateOrThrow(tx: Transaction): Promise<number> {
  const sim = await getConnection().simulateTransaction(new VersionedTransaction(tx.compileMessage()), {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: "confirmed",
  });
  if (sim.value.err) {
    if (sim.value.err === "AccountNotFound") {
      throw new RequestError("This account has no SOL yet — use the faucet to fund it", 422);
    }
    throw new RequestError(
      reasonFromLogs(sim.value.logs) ?? `Transaction simulation failed: ${JSON.stringify(sim.value.err)}`,
      422
    );
  }
  return sim.value.unitsConsumed ?? 0;
}

async function sendAndConfirmRaw(
  raw: Buffer | Uint8Array,
  lifetime: { blockhash: string; lastValidBlockHeight: number }
): Promise<string> {
  const connection = getConnection();
  const signature = await connection.sendRawTransaction(raw, { preflightCommitment: "confirmed" });
  const res = await connection.confirmTransaction({ signature, ...lifetime }, "confirmed");
  if (res.value.err) {
    const landed = await connection.getTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    throw new RequestError(
      reasonFromLogs(landed?.meta?.logMessages) ?? `Transaction failed: ${JSON.stringify(res.value.err)}`,
      422
    );
  }
  return signature;
}

/**
 * Simulates the instructions, then either signs and lands them with the demo key
 * or returns them unsigned for the connected wallet.
 */
async function execute(
  instructions: TransactionInstruction[],
  owner: PublicKey,
  signer: Keypair | null
): Promise<ExecutionResult> {
  const latest = await getConnection().getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: owner, ...latest }).add(...instructions);
  const computeUnits = await simulateOrThrow(tx);

  if (signer) {
    tx.sign(signer);
    const signature = await sendAndConfirmRaw(tx.serialize(), latest);
    return { mode: "demo", computeUnits, signature };
  }
  return {
    mode: "wallet",
    computeUnits,
    transaction: tx
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString("base64"),
  };
}

const RELAYABLE_PROGRAMS = new Set(
  [WICKLESS_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, ComputeBudgetProgram.programId].map((p) =>
    p.toBase58()
  )
);

/** Lands a transaction the browser wallet signed. Only Wickless transactions are relayed. */
export async function submitSignedTransaction(base64: string) {
  if (base64.length > 4_000) throw new RequestError("transaction is too large");
  let tx: Transaction;
  try {
    tx = Transaction.from(Buffer.from(base64, "base64"));
  } catch {
    throw new RequestError("transaction is not a valid serialized transaction");
  }
  if (!tx.feePayer || !tx.recentBlockhash) {
    throw new RequestError("transaction is missing a fee payer or blockhash");
  }
  if (!tx.instructions.every((ix) => RELAYABLE_PROGRAMS.has(ix.programId.toBase58()))) {
    throw new RequestError("Only Wickless transactions can be relayed", 403);
  }
  if (!tx.verifySignatures()) {
    throw new RequestError("transaction is missing a valid wallet signature");
  }
  const { lastValidBlockHeight } = await getConnection().getLatestBlockhash("confirmed");
  const signature = await sendAndConfirmRaw(tx.serialize(), {
    blockhash: tx.recentBlockhash,
    lastValidBlockHeight,
  });
  return { signature };
}

async function fetchMarket(program: WicklessProgram, symbol: string) {
  const key = marketPda(symbol);
  const account = await program.account.perpMarket.fetchNullable(key);
  if (!account) throw new RequestError(`Unknown market ${symbol}`, 404);
  return { key, account };
}

async function freshPositionId(market: PublicKey, owner: PublicKey): Promise<number> {
  const connection = getConnection();
  let id = Math.floor(Date.now() / 10) % 1_000_000_000;
  while (await connection.getAccountInfo(positionPda(market, owner, id))) id += 1;
  return id;
}

async function requireUsdc(owner: PublicKey, mint: PublicKey, needed: number) {
  const balance = await getUsdcBalance(owner, mint);
  if (balance + 1e-9 < needed) {
    throw new RequestError(
      `Insufficient USDC: ${formatUsd(balance)} available, ${formatUsd(needed)} needed — use the faucet to top up`
    );
  }
}

// ---------------------------------------------------------------------------
// Trading
// ---------------------------------------------------------------------------

export async function openPosition(params: {
  wallet?: PublicKey;
  symbol: string;
  collateralUsdc: number;
  leverage: number;
  isLong: boolean;
  bandLow: number;
  bandHigh: number;
}) {
  await ensureSeeded();
  const { owner, signer } = resolveActor(params.wallet);
  const program = getProgram(getServerKeypairs().trader);
  const { key: market, account } = await fetchMarket(program, params.symbol);

  const markPrice = toUi(account.markPrice);
  const maxLeverage = account.maxLeverageBps / 10_000;
  if (params.leverage > maxLeverage) {
    throw new RequestError(`${params.symbol} allows at most ${maxLeverage}x leverage`);
  }
  const maxBaseQty = (params.collateralUsdc * params.leverage) / markPrice;
  const preview = validateBandPreview({
    collateralUsdc: params.collateralUsdc,
    maxBaseQty,
    entryPrice: markPrice,
    bandLow: params.bandLow,
    bandHigh: params.bandHigh,
    isLong: params.isLong,
    rebalanceFeeBps: account.rebalanceFeeBps,
  });
  if (!preview.valid) throw new RequestError(preview.reason);
  await requireUsdc(owner, account.collateralMint, params.collateralUsdc);

  const positionId = await freshPositionId(market, owner);
  const position = positionPda(market, owner, positionId);
  const { ata: ownerCollateral, ix: ataIx } = createAtaIx(owner, account.collateralMint);
  const openIx = await program.methods
    .openBandPosition(
      new BN(positionId),
      toMicro(params.collateralUsdc),
      toMicroFloor(maxBaseQty), // floor so rounding never exceeds the leverage cap
      params.isLong,
      toMicro(params.bandLow),
      toMicro(params.bandHigh)
    )
    .accountsStrict({
      owner,
      market,
      vault: account.vault,
      ownerCollateral,
      position,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();

  const result = await execute([ataIx, openIx], owner, signer);
  return { ...result, positionId, positionAddress: position.toBase58() };
}

export async function closePosition(params: {
  wallet?: PublicKey;
  symbol: string;
  positionId: number;
}) {
  await ensureSeeded();
  const { owner, signer } = resolveActor(params.wallet);
  const program = getProgram(getServerKeypairs().trader);
  const { key: market, account } = await fetchMarket(program, params.symbol);

  const position = positionPda(market, owner, params.positionId);
  const pos = await program.account.bandPosition.fetchNullable(position);
  if (!pos) {
    throw new RequestError(`Position #${params.positionId} not found for this account on ${params.symbol}`, 404);
  }
  if (!pos.isOpen) throw new RequestError(`Position #${params.positionId} is already closed`);

  const { ata: ownerCollateral, ix: ataIx } = createAtaIx(owner, account.collateralMint);
  const closeIx = await program.methods
    .closePosition()
    .accountsStrict({
      owner,
      market,
      vault: account.vault,
      ownerCollateral,
      position,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();

  const result = await execute([ataIx, closeIx], owner, signer);
  return { ...result, positionId: params.positionId };
}

// ---------------------------------------------------------------------------
// LP vault
// ---------------------------------------------------------------------------

async function fetchPool(program: WicklessProgram, market: PublicKey, symbol: string) {
  const key = lpPoolPda(market);
  const pool = await program.account.lpPool.fetchNullable(key);
  if (!pool) throw new RequestError(`${symbol} has no LP pool yet`, 409);
  return { key, pool };
}

export async function depositLp(params: { wallet?: PublicKey; symbol: string; amountUsdc: number }) {
  await ensureSeeded();
  const { owner, signer } = resolveActor(params.wallet);
  const program = getProgram(getServerKeypairs().trader);
  const { key: market, account } = await fetchMarket(program, params.symbol);
  const { key: lpPool, pool } = await fetchPool(program, market, params.symbol);
  await requireUsdc(owner, account.collateralMint, params.amountUsdc);

  const amount = toMicro(params.amountUsdc);
  const totalShares = big(pool.totalShares);
  const totalLp = big(account.totalLpCollateral);
  const sharesPreview =
    totalShares === BigInt(0) || totalLp === BigInt(0)
      ? big(amount)
      : (big(amount) * totalShares) / totalLp;

  const { ata: providerCollateral, ix: ataIx } = createAtaIx(owner, account.collateralMint);
  const depositIx = await program.methods
    .depositLp(amount)
    .accountsStrict({
      provider: owner,
      market,
      lpPool,
      lpPosition: lpPositionPda(market, owner),
      vault: account.vault,
      providerCollateral,
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();

  const result = await execute([ataIx, depositIx], owner, signer);
  return { ...result, amountUsdc: params.amountUsdc, sharesMinted: Number(sharesPreview) / MICRO };
}

export async function withdrawLp(params: {
  wallet?: PublicKey;
  symbol: string;
  amountUsdc?: number;
  all?: boolean;
}) {
  await ensureSeeded();
  const { owner, signer } = resolveActor(params.wallet);
  const program = getProgram(getServerKeypairs().trader);
  const { key: market, account } = await fetchMarket(program, params.symbol);
  const { key: lpPool, pool } = await fetchPool(program, market, params.symbol);
  const lpPosition = lpPositionPda(market, owner);
  const lp = await program.account.lpPosition.fetchNullable(lpPosition);
  if (!lp || lp.shares.isZero()) throw new RequestError(`You have no LP shares in ${params.symbol}`);

  const totalShares = big(pool.totalShares);
  const totalLp = big(account.totalLpCollateral);
  const held = big(lp.shares);
  if (totalShares === BigInt(0) || totalLp === BigInt(0)) {
    throw new RequestError(`${params.symbol} LP pool is empty`);
  }

  let shares = held;
  if (!params.all) {
    const wanted = BigInt(Math.round((params.amountUsdc ?? 0) * MICRO));
    // Round shares up so the provider receives at least the requested amount.
    shares = (wanted * totalShares + totalLp - BigInt(1)) / totalLp;
    if (shares > held) shares = held;
  }
  if (shares <= BigInt(0)) throw new RequestError("Withdrawal amount is too small");

  const payout = (shares * totalLp) / totalShares;
  const openQty = big(account.totalLongQty) + big(account.totalShortQty);
  const reserve =
    ((openQty * big(account.markPrice)) / BigInt(MICRO)) * LP_RESERVE_BPS / BigInt(10_000);
  if (totalLp - payout < reserve) {
    const maxOut = totalLp > reserve ? totalLp - reserve : BigInt(0);
    throw new RequestError(
      `Withdrawal would breach the open-interest reserve — at most ${formatUsd(Number(maxOut) / MICRO)} of LP capital can leave ${params.symbol} right now`
    );
  }

  const { ata: providerCollateral, ix: ataIx } = createAtaIx(owner, account.collateralMint);
  const withdrawIx = await program.methods
    .withdrawLp(new BN(shares.toString()))
    .accountsStrict({
      provider: owner,
      market,
      lpPool,
      lpPosition,
      vault: account.vault,
      providerCollateral,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();

  const result = await execute([ataIx, withdrawIx], owner, signer);
  return {
    ...result,
    amountUsdc: Number(payout) / MICRO,
    sharesBurned: Number(shares) / MICRO,
  };
}

// ---------------------------------------------------------------------------
// Faucet, oracle and keeper (server roles)
// ---------------------------------------------------------------------------

/** Tops up SOL (when low) and mints test USDC to the demo trader or a connected wallet. */
export async function fundAccount(params: { wallet?: PublicKey; amountUsdc: number }) {
  await ensureSeeded();
  const { authority } = getServerKeypairs();
  const { owner } = resolveActor(params.wallet);
  const solAirdropped = await ensureSol(owner, 1, 2);
  await mintUsdc(authority, requireMint(), owner, params.amountUsdc);
  return { address: owner.toBase58(), amountUsdc: params.amountUsdc, solAirdropped };
}

/** Moves the oracle price, then permissionlessly rebalances every open position on the market. */
export async function shockPriceAndRebalanceAll(params: { symbol: string; newPrice: number }) {
  await ensureSeeded();
  const { authority, trader } = getServerKeypairs();
  const authProgram = getProgram(authority);
  const keeperProgram = getProgram(trader);
  const { key: market, account } = await fetchMarket(authProgram, params.symbol);

  const current = toUi(account.markPrice);
  if (params.newPrice < current / 100 || params.newPrice > current * 100) {
    throw new RequestError("A price shock must stay within 100x of the current mark");
  }

  const newMark = toMicro(params.newPrice);
  const oracleSig = await authProgram.methods
    .updateOraclePrice(newMark)
    .accountsStrict({ authority: authority.publicKey, market })
    .rpc({ commitment: "confirmed" });

  const open = (
    await keeperProgram.account.bandPosition.all([
      { memcmp: { offset: POSITION_MARKET_OFFSET, bytes: market.toBase58() } },
    ])
  ).filter((r) => r.account.isOpen && !r.account.lastMarkPrice.eq(newMark));

  const results = await Promise.allSettled(
    open.map((r) =>
      keeperProgram.methods
        .rebalanceBand()
        .accountsStrict({ keeper: trader.publicKey, market, position: r.publicKey })
        .rpc({ commitment: "confirmed" })
    )
  );
  const rebalancedSigs = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  for (const r of results) {
    if (r.status === "rejected") console.warn("Keeper rebalance failed:", r.reason);
  }

  return {
    oracleSig,
    rebalancedCount: rebalancedSigs.length,
    failedCount: results.length - rebalancedSigs.length,
    rebalancedSigs,
  };
}

// ---------------------------------------------------------------------------
// Flash-wick replay (isolated WICK-DEMO market, demo keys only)
// ---------------------------------------------------------------------------

export type ReplayPresetId = "flash_wick" | "black_swan" | "short_squeeze";

const REPLAY_PRESETS: Record<
  ReplayPresetId,
  {
    title: string;
    isLong: boolean;
    entryPrice: number;
    bandLow: number;
    bandHigh: number;
    collateralUsdc: number;
    leverage: number;
    path: { label: string; price: number }[];
  }
> = {
  flash_wick: {
    title: "SOL -17% Flash Wick & V-Bounce (5x Long)",
    isLong: true,
    entryPrice: 200,
    bandLow: 164,
    bandHigh: 180,
    collateralUsdc: 200,
    leverage: 5,
    path: [
      { label: "Entry", price: 200 },
      { label: "Band Top", price: 180 },
      { label: "Wick -12.5%", price: 175 },
      { label: "Wick -15%", price: 170 },
      { label: "Bottom -17%", price: 166 },
      { label: "Rebound 1", price: 172 },
      { label: "Re-entry 100%", price: 180 },
      { label: "Recovered", price: 196 },
    ],
  },
  black_swan: {
    title: "SOL -26% Deep Crash Below P_low (5x Long)",
    isLong: true,
    entryPrice: 200,
    bandLow: 164,
    bandHigh: 180,
    collateralUsdc: 200,
    leverage: 5,
    path: [
      { label: "Entry", price: 200 },
      { label: "Band Top", price: 180 },
      { label: "Drop -13%", price: 174 },
      { label: "Band Exit", price: 164 },
      { label: "Crash -21%", price: 158 },
      { label: "Bottom -26%", price: 148 },
    ],
  },
  short_squeeze: {
    title: "Short +14% Squeeze Wick & Fade (5x Short)",
    isLong: false,
    entryPrice: 200,
    bandLow: 216,
    bandHigh: 232,
    collateralUsdc: 200,
    leverage: 5,
    path: [
      { label: "Entry", price: 200 },
      { label: "Band Edge", price: 216 },
      { label: "Squeeze +12%", price: 224 },
      { label: "Peak +14%", price: 228 },
      { label: "Fade Back", price: 218 },
      { label: "Re-entry 100%", price: 210 },
      { label: "Target Hit", price: 190 },
    ],
  },
};

export async function runOnChainWickReplay(presetId: ReplayPresetId): Promise<WickReplayResult> {
  await ensureSeeded();
  const { authority, trader } = getServerKeypairs();
  const connection = getConnection();
  const authProg = getProgram(authority);
  const traderProg = getProgram(trader);
  const usdcMint = requireMint();
  const authUsdc = getAssociatedTokenAddressSync(usdcMint, authority.publicKey);
  const traderUsdc = getAssociatedTokenAddressSync(usdcMint, trader.publicKey);
  const preset = REPLAY_PRESETS[presetId];

  const demoSymbol = "WICK-DEMO";
  const mPda = marketPda(demoSymbol);
  const vPda = vaultPda(mPda);

  if (!(await connection.getAccountInfo(mPda))) {
    await authProg.methods
      .initializeMarket(demoSymbol, toMicro(preset.entryPrice), 15, 150_000, toMicro(50_000))
      .accountsStrict({
        authority: authority.publicKey,
        market: mPda,
        collateralMint: usdcMint,
        vault: vPda,
        authorityCollateral: authUsdc,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
        rent: SYSVAR_RENT_PUBKEY,
      })
      .rpc({ commitment: "confirmed" });
  } else {
    await authProg.methods
      .updateOraclePrice(toMicro(preset.entryPrice))
      .accountsStrict({ authority: authority.publicKey, market: mPda })
      .rpc({ commitment: "confirmed" });
  }

  // The replay spends demo USDC; keep the demo trader topped up so it never fails mid-run.
  if ((await getUsdcBalance(trader.publicKey, usdcMint)) < preset.collateralUsdc) {
    await mintUsdc(authority, usdcMint, trader.publicKey, 5_000);
  }

  const maxBaseQty = (preset.collateralUsdc * preset.leverage) / preset.entryPrice;
  const posId = await freshPositionId(mPda, trader.publicKey);
  const posPda = positionPda(mPda, trader.publicKey, posId);

  const openSig = await traderProg.methods
    .openBandPosition(
      new BN(posId),
      toMicro(preset.collateralUsdc),
      toMicroFloor(maxBaseQty),
      preset.isLong,
      toMicro(preset.bandLow),
      toMicro(preset.bandHigh)
    )
    .accountsStrict({
      owner: trader.publicKey,
      market: mPda,
      vault: vPda,
      ownerCollateral: traderUsdc,
      position: posPda,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc({ commitment: "confirmed" });

  // Legacy hard-perp comparison: 5% maintenance margin on notional.
  const hardMaint = preset.collateralUsdc * preset.leverage * 0.05;
  const hardLiqPrice = preset.isLong
    ? preset.entryPrice - (preset.collateralUsdc - hardMaint) / maxBaseQty
    : preset.entryPrice + (preset.collateralUsdc - hardMaint) / maxBaseQty;

  let hardLiquidated = false;
  const ticks: WickReplayTick[] = [
    {
      step: 0,
      label: preset.path[0].label,
      price: preset.entryPrice,
      wicklessEquity: preset.collateralUsdc,
      wicklessWeightPct: 100,
      wicklessQty: maxBaseQty,
      hardPerpEquity: preset.collateralUsdc,
      hardPerpLiquidated: false,
      rebalanceFee: 0,
      txSig: openSig,
    },
  ];

  let prevFees = 0;
  for (let i = 1; i < preset.path.length; i++) {
    const pt = preset.path[i];
    await authProg.methods
      .updateOraclePrice(toMicro(pt.price))
      .accountsStrict({ authority: authority.publicKey, market: mPda })
      .rpc({ commitment: "confirmed" });

    const rebSig = await traderProg.methods
      .rebalanceBand()
      .accountsStrict({ keeper: trader.publicKey, market: mPda, position: posPda })
      .rpc({ commitment: "confirmed" });

    const pAcc = await traderProg.account.bandPosition.fetch(posPda);
    const equity = toUi(pAcc.equity);
    const feesTotal = toUi(pAcc.rebalanceFeesPaid);
    const feeDelta = feesTotal - prevFees;
    prevFees = feesTotal;

    const hardRawEq =
      preset.collateralUsdc +
      (preset.isLong
        ? maxBaseQty * (pt.price - preset.entryPrice)
        : maxBaseQty * (preset.entryPrice - pt.price));
    if (
      (preset.isLong && pt.price <= hardLiqPrice) ||
      (!preset.isLong && pt.price >= hardLiqPrice) ||
      hardRawEq <= hardMaint
    ) {
      hardLiquidated = true;
    }

    ticks.push({
      step: i,
      label: pt.label,
      price: pt.price,
      wicklessEquity: equity,
      wicklessWeightPct: computeBandWeightPct(pt.price, preset.bandLow, preset.bandHigh, preset.isLong),
      wicklessQty: toUi(pAcc.activeBaseQty),
      hardPerpEquity: hardLiquidated ? 0 : Math.max(0, hardRawEq),
      hardPerpLiquidated: hardLiquidated,
      rebalanceFee: feeDelta,
      txSig: rebSig,
    });
  }

  await traderProg.methods
    .closePosition()
    .accountsStrict({
      owner: trader.publicKey,
      market: mPda,
      vault: vPda,
      ownerCollateral: traderUsdc,
      position: posPda,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc({ commitment: "confirmed" });

  const last = ticks[ticks.length - 1];
  return {
    presetId,
    title: preset.title,
    isLong: preset.isLong,
    entryPrice: preset.entryPrice,
    bandLow: preset.bandLow,
    bandHigh: preset.bandHigh,
    hardLiqPrice,
    collateralUsdc: preset.collateralUsdc,
    leverage: preset.leverage,
    finalWicklessPayout: last.wicklessEquity,
    finalHardPerpEquity: last.hardPerpEquity,
    wickSaved: hardLiquidated && last.wicklessEquity > 0,
    ticks,
  };
}
