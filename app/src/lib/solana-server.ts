import fs from "node:fs";
import path from "node:path";
import * as anchor from "@coral-xyz/anchor";
import { Program, type IdlAccounts } from "@coral-xyz/anchor";
import {
  AccountLayout,
  ASSOCIATED_TOKEN_PROGRAM_ID,
  MintLayout,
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
  Transaction,
  VersionedTransaction,
  sendAndConfirmTransaction,
  type AccountInfo,
  type TransactionInstruction,
} from "@solana/web3.js";
import BN from "bn.js";
import wicklessIdl from "../idl/wickless.json";
import type { Wickless } from "../idl/wickless";
import {
  computeBandWeightPct,
  computeLpValue,
  computeSmartBand,
  formatUsd,
  validateBandPreview,
} from "./band-math";
import { RequestError, reasonFromLogs } from "./errors";
import { DEFAULT_NETWORK, MAINNET_NETWORK, net, publicRpcUrl, redactKeys, runOnNetwork } from "./network";
import { MARKET_SPECS, REPLAY_MARKET, type Cluster, type MarketSpec } from "./market-specs";
import type {
  BandPositionView,
  Features,
  LpPositionView,
  PerpMarketView,
  ProtocolView,
  WalletMode,
  WickReplayResult,
  WickReplayTick,
  WicklessOverview,
} from "./types";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Cluster of the current request. */
export const currentCluster = (): Cluster => net().cluster;
const isMainnet = () => net().cluster === "mainnet-beta";

const ROOT_DIR = fs.existsSync(path.join(process.cwd(), "Anchor.toml"))
  ? process.cwd()
  : path.resolve(process.cwd(), "..");
const KEYS_DIR = path.join(ROOT_DIR, ".wickless-keys");
const ADMIN_PATH = path.join(KEYS_DIR, "authority.json");
const TRADER_PATH = path.join(KEYS_DIR, "trader.json");

const MICRO = 1_000_000;
/** Default slippage tolerance for trades and LP actions. */
const DEFAULT_SLIPPAGE_BPS = 50;
const priorityFeeMicroLamports = () => Number(process.env.WICKLESS_PRIORITY_FEE_MICROLAMPORTS ?? (isMainnet() ? 20_000 : 0));
/** BandPosition layout: discriminator(8) + position_id(8) + owner(32) + market(32). */
const POSITION_OWNER_OFFSET = 16;
const POSITION_MARKET_OFFSET = 48;

export const WICKLESS_PROGRAM_ID = new PublicKey(wicklessIdl.address);
const listedSpecs = (): MarketSpec[] => MARKET_SPECS[net().cluster];

type WicklessProgram = Program<Wickless>;
type MarketAccount = IdlAccounts<Wickless>["perpMarket"];
type PositionAccount = IdlAccounts<Wickless>["bandPosition"];
type ConfigAccount = IdlAccounts<Wickless>["protocolConfig"];

// ---------------------------------------------------------------------------
// Keys, connection, program
// ---------------------------------------------------------------------------

function readKeypairFile(filePath: string): Keypair {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(raw));
}

/**
 * Server-held keys exist only off mainnet: from an env var (JSON byte array, for hosted devnet
 * demos) or from .wickless-keys/ (localnet; created on first use).
 */
function loadServerKey(envName: string, filePath: string): Keypair | null {
  const fromEnv = process.env[envName];
  if (fromEnv) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fromEnv) as number[]));
  if (fs.existsSync(filePath)) return readKeypairFile(filePath);
  if (net().cluster !== "localnet") return null;
  fs.mkdirSync(KEYS_DIR, { recursive: true });
  const kp = Keypair.generate();
  fs.writeFileSync(filePath, JSON.stringify(Array.from(kp.secretKey)), { mode: 0o600 });
  return kp;
}

const NO_KEYS = { admin: null, trader: null } as const;
let cachedKeys: { admin: Keypair | null; trader: Keypair | null } | null = null;

/** `admin`: protocol admin, manual-oracle setter and test USDC mint authority. `trader`: demo account and keeper. */
function serverKeys(): { admin: Keypair | null; trader: Keypair | null } {
  if (isMainnet()) return NO_KEYS;
  cachedKeys ??= {
    admin: loadServerKey("WICKLESS_ADMIN_KEYPAIR", ADMIN_PATH),
    trader: loadServerKey("WICKLESS_DEMO_KEYPAIR", TRADER_PATH),
  };
  return cachedKeys;
}

function requireAdmin(): Keypair {
  const { admin } = serverKeys();
  if (!admin) throw new RequestError("This deployment has no admin key", 403);
  return admin;
}

function requireTrader(): Keypair {
  const { trader } = serverKeys();
  if (!trader) throw new RequestError("Connect a wallet to trade", 401);
  return trader;
}

const connections = new Map<string, Connection>();
export function getConnection() {
  const { rpcUrl } = net();
  let connection = connections.get(rpcUrl);
  if (!connection) connections.set(rpcUrl, (connection = new Connection(rpcUrl, "confirmed")));
  return connection;
}

const readOnlyWallet = new anchor.Wallet(Keypair.generate());
function getProgram(signer?: Keypair): WicklessProgram {
  const provider = new anchor.AnchorProvider(
    getConnection(),
    signer ? new anchor.Wallet(signer) : readOnlyWallet,
    { commitment: "confirmed" }
  );
  return new Program<Wickless>(wicklessIdl as unknown as Wickless, provider);
}

// ---------------------------------------------------------------------------
// PDAs, units, Pyth
// ---------------------------------------------------------------------------

const pda = (...seeds: (Buffer | Uint8Array)[]) => PublicKey.findProgramAddressSync(seeds, WICKLESS_PROGRAM_ID)[0];
export const configPda = () => pda(Buffer.from("wickless_config"));
export const marketPda = (symbol: string) => pda(Buffer.from("wickless_market"), Buffer.from(symbol));
export const vaultPda = (market: PublicKey) => pda(Buffer.from("wickless_vault"), market.toBuffer());
export const lpPositionPda = (market: PublicKey, provider: PublicKey) =>
  pda(Buffer.from("wickless_lp"), market.toBuffer(), provider.toBuffer());
export const positionPda = (market: PublicKey, owner: PublicKey, positionId: number) =>
  pda(
    Buffer.from("wickless_position"),
    market.toBuffer(),
    owner.toBuffer(),
    new BN(positionId).toArrayLike(Buffer, "le", 8)
  );

const toUi = (v: { toString(): string }) => Number(v.toString()) / MICRO;
const toMicro = (v: number) => new BN(Math.round(v * MICRO).toString());
const toMicroFloor = (v: number) => new BN(Math.floor(v * MICRO).toString());
const big = (v: { toString(): string }) => BigInt(v.toString());
const isPyth = (m: MarketAccount) => "pyth" in m.oracleSource;
const nowSecs = () => Math.floor(Date.now() / 1000);

function decodeTokenAmount(info: AccountInfo<Buffer> | null): number {
  return info ? Number(AccountLayout.decode(info.data).amount) / MICRO : 0;
}

/** Reads a fully verified Pyth PriceUpdateV2 (same checks as programs/wickless/src/oracle.rs). */
function readPythPrice(info: AccountInfo<Buffer> | null, feedId: number[]): { price: number; publishTime: number } | null {
  const d = info?.data;
  if (!d || d.length < 134 || d[40] !== 1) return null;
  if (!Buffer.from(feedId).equals(d.subarray(41, 73))) return null;
  const price = Number(d.readBigInt64LE(73));
  const exponent = d.readInt32LE(89);
  if (price <= 0) return null;
  return { price: price * 10 ** exponent, publishTime: Number(d.readBigInt64LE(93)) };
}

async function getUsdcBalance(owner: PublicKey, mint: PublicKey | null): Promise<number> {
  if (!mint) return 0;
  return decodeTokenAmount(await getConnection().getAccountInfo(getAssociatedTokenAddressSync(mint, owner)));
}

function createAtaIx(owner: PublicKey, mint: PublicKey) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  return { ata, ix: createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, mint) };
}

// ---------------------------------------------------------------------------
// Localnet seeding
// ---------------------------------------------------------------------------

async function ensureSol(pubkey: PublicKey, minSol: number, topUpSol: number): Promise<number> {
  const connection = getConnection();
  if ((await connection.getBalance(pubkey)) >= minSol * LAMPORTS_PER_SOL) return 0;
  try {
    const latest = await connection.getLatestBlockhash("confirmed");
    const signature = await connection.requestAirdrop(pubkey, topUpSol * LAMPORTS_PER_SOL);
    await connection.confirmTransaction({ signature, ...latest }, "confirmed");
    return topUpSol;
  } catch (err) {
    if (net().isLocal) throw err;
    console.warn(`Airdrop to ${pubkey.toBase58()} failed on ${publicRpcUrl()}:`, err);
    return 0;
  }
}

/** Public devnet airdrops are often refused. A connected wallet with almost no SOL gets a small
 *  amount from the admin instead, so it can pay fees and position rent. Never on mainnet. */
const FEE_SOL_FLOOR = 0.005;
const FEE_SOL_GRANT = 0.01;
async function sendFeeSol(admin: Keypair, owner: PublicKey): Promise<number> {
  if (net().isLocal || isMainnet()) return 0;
  const connection = getConnection();
  try {
    if ((await connection.getBalance(owner)) >= FEE_SOL_FLOOR * LAMPORTS_PER_SOL) return 0;
    const lamports = FEE_SOL_GRANT * LAMPORTS_PER_SOL;
    // Keep enough in the admin account for its own minting and oracle transactions.
    if ((await connection.getBalance(admin.publicKey)) < lamports + 0.05 * LAMPORTS_PER_SOL) return 0;
    const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: owner, lamports }));
    await sendAndConfirmTransaction(connection, tx, [admin], { commitment: "confirmed" });
    return FEE_SOL_GRANT;
  } catch (err) {
    console.warn(`Fee SOL transfer to ${owner.toBase58()} failed:`, redactKeys(String(err)));
    return 0;
  }
}

async function mintUsdc(admin: Keypair, mint: PublicKey, owner: PublicKey, amountUsdc: number) {
  const ata = getAssociatedTokenAddressSync(mint, owner);
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, ata, owner, mint),
    createMintToInstruction(mint, ata, admin.publicKey, BigInt(Math.round(amountUsdc * MICRO)))
  );
  await sendAndConfirmTransaction(getConnection(), tx, [admin], { commitment: "confirmed" });
  return ata;
}

function marketParams(spec: Pick<MarketSpec, Exclude<keyof MarketSpec, "base">> & { base?: string }) {
  return {
    symbol: spec.symbol,
    oracleSource: spec.oracle === "pyth" ? { pyth: {} } : { manual: {} },
    pythFeedId: new Array(32).fill(0),
    initialPrice: toMicro(spec.initialPrice ?? 0),
    maxPriceAgeSecs: spec.maxPriceAgeSecs,
    maxConfBps: spec.maxConfBps,
    rebalanceFeeBps: spec.rebalanceFeeBps,
    takerFeeBps: spec.takerFeeBps,
    maxLeverageBps: Math.round(spec.maxLeverage * 10_000),
    minLpReserveBps: spec.minLpReserveBps,
    maxPositionNotional: toMicro(spec.maxPositionUsd),
    maxOpenNotional: toMicro(spec.maxOpenInterestUsd),
    maxLpCollateral: toMicro(spec.maxLpUsd),
    initialLpUsdc: toMicro(spec.seedLpUsd),
  };
}

async function createManualMarket(admin: Keypair, mint: PublicKey, spec: Parameters<typeof marketParams>[0]) {
  const market = marketPda(spec.symbol);
  await getProgram(admin)
    .methods.initializeMarket(marketParams(spec) as never)
    .accountsStrict({
      admin: admin.publicKey,
      config: configPda(),
      market,
      collateralMint: mint,
      vault: vaultPda(market),
      adminCollateral: getAssociatedTokenAddressSync(mint, admin.publicKey),
      adminLpPosition: lpPositionPda(market, admin.publicKey),
      oracle: SystemProgram.programId,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .rpc({ commitment: "confirmed" });
}

let seedPromise: Promise<void> | null = null;

/** Localnet only: idempotently creates the config, test USDC, listed markets and a starter position. */
export function ensureSeeded(): Promise<void> {
  if (net().cluster !== "localnet") return Promise.resolve();
  seedPromise ??= seed().finally(() => {
    seedPromise = null;
  });
  return seedPromise;
}

async function seed() {
  const connection = getConnection();
  const admin = requireAdmin();
  const trader = requireTrader();
  const markets = listedSpecs().map((m) => marketPda(m.symbol));
  const starter = positionPda(markets[0], trader.publicKey, 1);
  const infos = await connection.getMultipleAccountsInfo([configPda(), ...markets, starter]);
  if (infos.every(Boolean)) return;

  const program = getProgram(admin);
  await ensureSol(admin.publicKey, 10, 50);
  await ensureSol(trader.publicKey, 5, 20);

  let config = infos[0] ? await program.account.protocolConfig.fetch(configPda()) : null;
  if (!config) {
    const mint = await createMint(connection, admin, admin.publicKey, null, 6);
    const programData = PublicKey.findProgramAddressSync(
      [WICKLESS_PROGRAM_ID.toBuffer()],
      new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111")
    )[0];
    try {
      await program.methods
        .initializeConfig(admin.publicKey)
        .accountsStrict({
          upgradeAuthority: admin.publicKey,
          config: configPda(),
          collateralMint: mint,
          program: WICKLESS_PROGRAM_ID,
          programData,
          systemProgram: SystemProgram.programId,
        })
        .rpc({ commitment: "confirmed" });
    } catch (err) {
      throw new RequestError(
        `Could not create the protocol config (${reasonFromLogs((err as { logs?: string[] }).logs) ?? "is the validator from npm run localnet?"}). The localnet admin key must be the program's upgrade authority.`,
        503
      );
    }
    config = await program.account.protocolConfig.fetch(configPda());
  }
  if (!config.admin.equals(admin.publicKey)) {
    throw new RequestError("The localnet admin key is not the protocol admin on this validator", 503);
  }
  const mint = config.collateralMint;
  const adminUsdc = await getUsdcBalance(admin.publicKey, mint);
  const needed = listedSpecs().reduce((s, m) => s + m.seedLpUsd, 0) + 100_000;
  if (adminUsdc < needed) await mintUsdc(admin, mint, admin.publicKey, needed - adminUsdc + 1_000_000);
  if ((await getUsdcBalance(trader.publicKey, mint)) < 1_000) await mintUsdc(admin, mint, trader.publicKey, 25_000);

  for (const [i, spec] of listedSpecs().entries()) {
    if (!infos[i + 1]) await createManualMarket(admin, mint, spec);
  }

  // One starter SOL-PERP long so the demo terminal has something to inspect.
  if (!infos[infos.length - 1]) {
    const spec = listedSpecs()[0];
    const price = spec.initialPrice ?? 1;
    const band = computeSmartBand(price, true, 5);
    await getProgram(trader)
      .methods.openBandPosition(new BN(1), toMicro(500), toMicroFloor((500 * 5) / price), true, toMicro(band.bandLow), toMicro(band.bandHigh), new BN(0))
      .accountsStrict({
        owner: trader.publicKey,
        config: configPda(),
        market: markets[0],
        vault: vaultPda(markets[0]),
        ownerCollateral: getAssociatedTokenAddressSync(mint, trader.publicKey),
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

function resolveActor(wallet?: PublicKey): { owner: PublicKey | null; signer: Keypair | null; mode: WalletMode } {
  const { trader } = serverKeys();
  if (wallet && !(trader && wallet.equals(trader.publicKey))) return { owner: wallet, signer: null, mode: "wallet" };
  if (trader) return { owner: trader.publicKey, signer: trader, mode: "demo" };
  return { owner: null, signer: null, mode: "none" };
}

function requireActor(wallet?: PublicKey) {
  const actor = resolveActor(wallet);
  if (!actor.owner) throw new RequestError("Connect a wallet to continue", 401);
  return actor as { owner: PublicKey; signer: Keypair | null; mode: WalletMode };
}

interface PricedMarket {
  key: PublicKey;
  account: MarketAccount;
  /** Price the next transaction will settle at (after sync_price). */
  price: number;
  oraclePrice: number | null;
  priceUpdatedAt: number;
}

function priceMarket(key: PublicKey, account: MarketAccount, oracleInfo: AccountInfo<Buffer> | null): PricedMarket {
  const mark = toUi(account.markPrice);
  const markTs = Number(account.lastUpdateTs.toString());
  const oracle = isPyth(account) ? readPythPrice(oracleInfo, account.pythFeedId) : null;
  if (oracle && oracle.publishTime > markTs) {
    return { key, account, price: oracle.price, oraclePrice: oracle.price, priceUpdatedAt: oracle.publishTime };
  }
  return { key, account, price: mark, oraclePrice: null, priceUpdatedAt: markTs };
}

function lpValueAt(a: MarketAccount, price: number) {
  return computeLpValue({
    totalLpCollateral: toUi(a.totalLpCollateral),
    totalOpenCollateral: toUi(a.totalOpenCollateral),
    totalOpenEquity: toUi(a.totalOpenEquity),
    longQty: toUi(a.totalLongQty),
    shortQty: toUi(a.totalShortQty),
    longSettledNotional: toUi(a.longSettledNotional),
    shortSettledNotional: toUi(a.shortSettledNotional),
    price,
  });
}

function buildMarketView(pm: PricedMarket, vaultInfo: AccountInfo<Buffer> | null): PerpMarketView {
  const a = pm.account;
  const price = pm.price;
  const pyth = isPyth(a);
  const lpCash = toUi(a.totalLpCollateral);
  const shares = toUi(a.totalLpShares);
  const lpValue = lpValueAt(a, price);
  const longMax = toUi(a.totalLongMaxQty) * price;
  const shortMax = toUi(a.totalShortMaxQty) * price;
  const reserveFrac = a.minLpReserveBps / 10_000;
  const reserve = Math.max(longMax, shortMax) * reserveFrac;
  const ageSecs = Math.max(0, nowSecs() - pm.priceUpdatedAt);
  const cap = (v: BN) => (v.isZero() ? null : toUi(v));
  const oiCap = cap(a.maxOpenNotional);
  const capacityByLp = lpCash / reserveFrac - Math.max(longMax, shortMax);
  const capacityByCap = oiCap === null ? Infinity : oiCap - Math.max(longMax, shortMax);

  return {
    address: pm.key.toBase58(),
    symbol: a.symbol,
    base: a.symbol.split("-")[0],
    oracleSource: pyth ? "pyth" : "manual",
    oracleAddress: pyth ? a.oracle.toBase58() : null,
    markPrice: toUi(a.markPrice),
    oraclePrice: pm.oraclePrice,
    price,
    priceUpdatedAt: pm.priceUpdatedAt,
    priceAgeSecs: ageSecs,
    maxPriceAgeSecs: a.maxPriceAgeSecs,
    priceStale: pyth && ageSecs > a.maxPriceAgeSecs,
    rebalanceFeeBps: a.rebalanceFeeBps,
    takerFeeBps: a.takerFeeBps,
    maxLeverage: a.maxLeverageBps / 10_000,
    minLpReservePct: reserveFrac * 100,
    maxPositionNotional: cap(a.maxPositionNotional),
    maxOpenNotional: oiCap,
    maxLpCollateral: cap(a.maxLpCollateral),
    paused: a.paused,
    vaultUsdc: decodeTokenAmount(vaultInfo),
    totalLpCollateral: lpCash,
    totalLpShares: shares,
    lpValue,
    lpSharePrice: shares > 0 ? lpValue / shares : 1,
    longQty: toUi(a.totalLongQty),
    shortQty: toUi(a.totalShortQty),
    longNotional: toUi(a.totalLongQty) * price,
    shortNotional: toUi(a.totalShortQty) * price,
    longMaxNotional: longMax,
    shortMaxNotional: shortMax,
    lpReserveRequired: reserve,
    lpWithdrawable: Math.max(0, lpCash - reserve),
    utilizationPct: lpCash > 0 ? Math.min(100, (reserve / lpCash) * 100) : 0,
    openInterestCapacity: Math.max(0, Math.min(capacityByLp, capacityByCap)),
    totalPositions: Number(a.totalPositions.toString()),
    rebalanceCount: Number(a.rebalanceCount.toString()),
    wickSavesCount: Number(a.wickSavesCount.toString()),
    totalFeesCollected: toUi(a.totalFeesCollected),
  };
}

function buildPositionView(address: PublicKey, a: PositionAccount, m: PerpMarketView): BandPositionView {
  const entryPrice = toUi(a.entryPrice);
  const lastMark = toUi(a.lastMarkPrice);
  const activeQty = toUi(a.activeBaseQty);
  const maxQty = toUi(a.maxBaseQty);
  const storedEquity = toUi(a.equity);
  const collateral = toUi(a.collateralDeposited);
  const bandLow = toUi(a.bandLow);
  const bandHigh = toUi(a.bandHigh);
  const { isLong, isOpen } = a;

  const unrealized = activeQty * (isLong ? m.price - lastMark : lastMark - m.price);
  const liveEquity = isOpen ? Math.max(0, storedEquity + unrealized) : 0;
  const settledPayout = isOpen ? null : storedEquity;
  const { hardLiqPrice } = validateBandPreview({
    collateralUsdc: collateral,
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
    collateralDeposited: collateral,
    storedEquity,
    liveEquity,
    unrealizedPnl: isOpen ? liveEquity - collateral : 0,
    settledPayout,
    realizedPnl: settledPayout === null ? null : settledPayout - collateral,
    maxBaseQty: maxQty,
    activeBaseQty: activeQty,
    currentWeightPct: isOpen ? computeBandWeightPct(m.price, bandLow, bandHigh, isLong) : 0,
    exposurePct: isOpen && maxQty > 0 ? (activeQty / maxQty) * 100 : 0,
    minWeightPctSeen: a.minWeightBpsSeen / 100,
    entryPrice,
    lastMarkPrice: lastMark,
    currentPrice: m.price,
    bandLow,
    bandHigh,
    hardPerpLiqPrice: hardLiqPrice,
    rebalanceFeesPaid: toUi(a.rebalanceFeesPaid),
    takerFeesPaid: toUi(a.takerFeesPaid),
    rebalanceTicks: a.rebalanceTicks,
    openedAt: Number(a.openedAt.toString()),
    closedAt: Number(a.closedAt.toString()),
    isOpen,
  };
}

function featuresFor(config: ConfigAccount | null, mintInfo: AccountInfo<Buffer> | null): Features {
  const { admin, trader } = serverKeys();
  const isAdmin = Boolean(admin && config?.admin.equals(admin.publicKey));
  const mintAuthority =
    mintInfo && mintInfo.owner.equals(TOKEN_PROGRAM_ID) && mintInfo.data.length === MintLayout.span
      ? MintLayout.decode(mintInfo.data)
      : null;
  const canMint = Boolean(
    admin && mintAuthority?.mintAuthorityOption && new PublicKey(mintAuthority.mintAuthority).equals(admin.publicKey)
  );
  const manual = Boolean(isAdmin && config?.manualOracleEnabled);
  return {
    demoTrading: Boolean(trader),
    faucet: canMint,
    oracleControls: manual,
    replay: manual && canMint && Boolean(trader),
  };
}

const NO_FEATURES: Features = { demoTrading: false, faucet: false, oracleControls: false, replay: false };

/** Fetches listed markets with their vault, oracle and the config/mint in one round trip. */
async function loadMarkets(program: WicklessProgram) {
  const raw = await program.account.perpMarket.all();
  const listed = raw
    .filter((r) => listedSpecs().some((s) => s.symbol === r.account.symbol))
    .sort((a, b) => listedSpecs().findIndex((s) => s.symbol === a.account.symbol) - listedSpecs().findIndex((s) => s.symbol === b.account.symbol));
  const config = await program.account.protocolConfig.fetchNullable(configPda());
  // Fetch only accounts that exist: vaults, Pyth oracles, and the collateral mint.
  const keys: (PublicKey | null)[] = [
    ...listed.map((r) => r.account.vault),
    ...listed.map((r) => (isPyth(r.account) ? r.account.oracle : null)),
    config?.collateralMint ?? null,
  ];
  const real = keys.filter((k): k is PublicKey => k !== null);
  const fetched = real.length ? await getConnection().getMultipleAccountsInfo(real) : [];
  let cursor = 0;
  const infos = keys.map((k) => (k ? fetched[cursor++] : null));
  const n = listed.length;
  const priced = listed.map((r, i) => priceMarket(r.publicKey, r.account, infos[n + i]));
  return { config, priced, vaultInfos: infos.slice(0, n), mintInfo: infos[2 * n] };
}

export async function getOverview(wallet?: PublicKey): Promise<WicklessOverview> {
  const { owner, mode } = resolveActor(wallet);
  const { trader } = serverKeys();
  const connection = getConnection();
  const base = {
    cluster: net().cluster,
    defaultCluster: DEFAULT_NETWORK.cluster,
    mainnetSwitch: MAINNET_NETWORK !== null,
    rpcUrl: publicRpcUrl(),
    programId: WICKLESS_PROGRAM_ID.toBase58(),
    walletMode: mode,
    walletAddress: owner?.toBase58() ?? null,
    demoTraderAddress: trader?.publicKey.toBase58() ?? null,
  };

  // A mainnet network without an RPC is selectable but reads as "nothing deployed yet".
  if (!net().configured) {
    return {
      ...base, online: true, slot: 0, protocol: null, features: NO_FEATURES, usdcMint: null,
      walletUsdc: 0, walletSol: 0, markets: [], positions: [], lpPositions: [],
    };
  }

  try {
    const slot = await connection.getSlot("confirmed");
    await ensureSeeded();
    const program = getProgram();
    const { config, priced, vaultInfos, mintInfo } = await loadMarkets(program);
    const marketViews = priced.map((pm, i) => buildMarketView(pm, vaultInfos[i]));
    const marketMap = new Map(marketViews.map((m) => [m.address, m]));
    const mint = config?.collateralMint ?? null;

    let positions: BandPositionView[] = [];
    let lpPositions: LpPositionView[] = [];
    let walletUsdc = 0;
    let walletSol = 0;
    if (owner) {
      const [lamports, usdc, rawPositions, lpAccounts] = await Promise.all([
        connection.getBalance(owner),
        getUsdcBalance(owner, mint),
        program.account.bandPosition.all([{ memcmp: { offset: POSITION_OWNER_OFFSET, bytes: owner.toBase58() } }]),
        program.account.lpPosition.fetchMultiple(priced.map((pm) => lpPositionPda(pm.key, owner))),
      ]);
      walletSol = lamports / LAMPORTS_PER_SOL;
      walletUsdc = usdc;
      positions = rawPositions
        .filter((r) => marketMap.has(r.account.market.toBase58()))
        .map((r) => buildPositionView(r.publicKey, r.account, marketMap.get(r.account.market.toBase58())!))
        .sort((a, b) => Number(b.isOpen) - Number(a.isOpen) || (b.closedAt || b.openedAt) - (a.closedAt || a.openedAt));
      lpPositions = lpAccounts.flatMap((acc, i) => {
        if (!acc || acc.shares.isZero()) return [];
        const m = marketViews[i];
        const shares = toUi(acc.shares);
        const valueUsdc = shares * m.lpSharePrice;
        const totalDeposited = toUi(acc.totalDeposited);
        const totalWithdrawn = toUi(acc.totalWithdrawn);
        return [{
          address: lpPositionPda(priced[i].key, owner).toBase58(),
          market: m.address,
          symbol: m.symbol,
          shares,
          valueUsdc,
          totalDeposited,
          totalWithdrawn,
          pnlUsdc: valueUsdc + totalWithdrawn - totalDeposited,
        }];
      });
    }

    const protocol: ProtocolView | null = config
      ? {
          admin: config.admin.toBase58(),
          collateralMint: config.collateralMint.toBase58(),
          paused: config.paused,
          manualOracleEnabled: config.manualOracleEnabled,
        }
      : null;

    return {
      ...base,
      online: true,
      slot,
      protocol,
      features: featuresFor(config, mintInfo),
      usdcMint: mint?.toBase58() ?? null,
      walletUsdc,
      walletSol,
      markets: marketViews,
      positions,
      lpPositions,
    };
  } catch (err) {
    if (!(err instanceof RequestError)) console.error("Wickless overview error:", redactKeys(String(err)));
    return {
      ...base,
      online: false,
      error: redactKeys(err instanceof Error ? err.message.split("\n")[0] : String(err)),
      slot: 0,
      protocol: null,
      features: NO_FEATURES,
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
  mode: Exclude<WalletMode, "none">;
  computeUnits: number;
  signature?: string;
  transaction?: string;
}

async function simulate(tx: Transaction): Promise<number> {
  const sim = await getConnection().simulateTransaction(new VersionedTransaction(tx.compileMessage()), {
    sigVerify: false,
    replaceRecentBlockhash: true,
    commitment: "confirmed",
  });
  if (sim.value.err) {
    if (sim.value.err === "AccountNotFound") {
      throw new RequestError(
        serverKeys().admin ? "This account has no SOL yet — use the faucet to fund it" : "This account has no SOL for fees",
        422
      );
    }
    throw new RequestError(
      reasonFromLogs(sim.value.logs) ?? `Transaction simulation failed: ${JSON.stringify(sim.value.err)}`,
      422
    );
  }
  return sim.value.unitsConsumed ?? 0;
}

async function sendAndConfirmRaw(raw: Buffer | Uint8Array, lifetime: { blockhash: string; lastValidBlockHeight: number }) {
  const connection = getConnection();
  const signature = await connection.sendRawTransaction(raw, { preflightCommitment: "confirmed" });
  const res = await connection.confirmTransaction({ signature, ...lifetime }, "confirmed");
  if (res.value.err) {
    const landed = await connection.getTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    throw new RequestError(reasonFromLogs(landed?.meta?.logMessages) ?? `Transaction failed: ${JSON.stringify(res.value.err)}`, 422);
  }
  return signature;
}

/**
 * Simulates the instructions, sizes the compute budget from the simulation, then either signs
 * and lands the transaction with the demo key or returns it unsigned for the connected wallet.
 */
async function execute(instructions: TransactionInstruction[], owner: PublicKey, signer: Keypair | null): Promise<ExecutionResult> {
  const latest = await getConnection().getLatestBlockhash("confirmed");
  const units = await simulate(new Transaction({ feePayer: owner, ...latest }).add(...instructions));
  const budget = [ComputeBudgetProgram.setComputeUnitLimit({ units: Math.ceil(units * 1.2) + 5_000 })];
  if (priorityFeeMicroLamports() > 0) {
    budget.push(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: priorityFeeMicroLamports() }));
  }
  const tx = new Transaction({ feePayer: owner, ...latest }).add(...budget, ...instructions);

  if (signer) {
    tx.sign(signer);
    return { mode: "demo", computeUnits: units, signature: await sendAndConfirmRaw(tx.serialize(), latest) };
  }
  return {
    mode: "wallet",
    computeUnits: units,
    transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"),
  };
}

const RELAYABLE_PROGRAMS = new Set(
  [WICKLESS_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, ComputeBudgetProgram.programId].map((p) => p.toBase58())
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
  if (!tx.feePayer || !tx.recentBlockhash) throw new RequestError("transaction is missing a fee payer or blockhash");
  if (!tx.instructions.every((ix) => RELAYABLE_PROGRAMS.has(ix.programId.toBase58()))) {
    throw new RequestError("Only Wickless transactions can be relayed", 403);
  }
  if (!tx.verifySignatures()) throw new RequestError("transaction is missing a valid wallet signature");
  const { lastValidBlockHeight } = await getConnection().getLatestBlockhash("confirmed");
  return { signature: await sendAndConfirmRaw(tx.serialize(), { blockhash: tx.recentBlockhash, lastValidBlockHeight }) };
}

async function fetchPricedMarket(program: WicklessProgram, symbol: string): Promise<PricedMarket> {
  if (!listedSpecs().some((s) => s.symbol === symbol) && symbol !== REPLAY_MARKET) {
    throw new RequestError(`Unknown market ${symbol}`, 404);
  }
  const key = marketPda(symbol);
  const account = await program.account.perpMarket.fetchNullable(key);
  if (!account) throw new RequestError(`Market ${symbol} does not exist on ${net().cluster}`, 404);
  const oracleInfo = isPyth(account) ? await getConnection().getAccountInfo(account.oracle) : null;
  const pm = priceMarket(key, account, oracleInfo);
  if (isPyth(account) && nowSecs() - pm.priceUpdatedAt > account.maxPriceAgeSecs) {
    throw new RequestError(`The ${account.symbol} oracle price is ${nowSecs() - pm.priceUpdatedAt}s old (limit ${account.maxPriceAgeSecs}s); wait for the keeper to refresh it`, 503);
  }
  return pm;
}

/** Pyth markets copy the latest oracle price in first, in the same transaction. */
async function syncIxs(program: WicklessProgram, pm: PricedMarket): Promise<TransactionInstruction[]> {
  if (!isPyth(pm.account)) return [];
  return [await program.methods.syncPrice().accountsStrict({ market: pm.key, oracle: pm.account.oracle }).instruction()];
}

async function requireAcceptingRisk(program: WicklessProgram, pm: PricedMarket) {
  if (pm.account.paused) throw new RequestError(`${pm.account.symbol} is paused for new positions and deposits`, 409);
  const config = await program.account.protocolConfig.fetchNullable(configPda());
  if (!config) throw new RequestError("The protocol is not initialized on this cluster", 503);
  if (config.paused) throw new RequestError("The protocol is paused for new positions and deposits", 409);
}

async function freshPositionId(market: PublicKey, owner: PublicKey): Promise<number> {
  let id = Math.floor(Date.now() / 10) % 1_000_000_000;
  while (await getConnection().getAccountInfo(positionPda(market, owner, id))) id += 1;
  return id;
}

async function requireUsdc(owner: PublicKey, mint: PublicKey, needed: number) {
  const balance = await getUsdcBalance(owner, mint);
  if (balance + 1e-9 < needed) {
    throw new RequestError(`Insufficient USDC: ${formatUsd(balance)} available, ${formatUsd(needed)} needed`);
  }
}

function slippageFrac(bps?: number) {
  return Math.min(Math.max(bps ?? DEFAULT_SLIPPAGE_BPS, 1), 500) / 10_000;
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
  slippageBps?: number;
}) {
  await ensureSeeded();
  const { owner, signer } = requireActor(params.wallet);
  const program = getProgram();
  const pm = await fetchPricedMarket(program, params.symbol);
  const a = pm.account;
  await requireAcceptingRisk(program, pm);

  const slip = slippageFrac(params.slippageBps);
  const maxLeverage = a.maxLeverageBps / 10_000;
  if (params.leverage > maxLeverage) throw new RequestError(`${params.symbol} allows at most ${maxLeverage}x leverage`);
  // Leave room for the price to move by the slippage tolerance without breaching the leverage cap.
  const leverage = Math.min(params.leverage, maxLeverage / (1 + slip));
  const maxBaseQty = (params.collateralUsdc * leverage) / pm.price;
  const preview = validateBandPreview({
    collateralUsdc: params.collateralUsdc,
    maxBaseQty,
    entryPrice: pm.price,
    bandLow: params.bandLow,
    bandHigh: params.bandHigh,
    isLong: params.isLong,
    rebalanceFeeBps: a.rebalanceFeeBps,
    takerFeeBps: a.takerFeeBps,
    maxLeverage,
  });
  if (!preview.valid) throw new RequestError(preview.reason);
  if (!a.maxPositionNotional.isZero() && preview.notional > toUi(a.maxPositionNotional)) {
    throw new RequestError(`${params.symbol} positions are capped at ${formatUsd(toUi(a.maxPositionNotional))} notional`);
  }
  await requireUsdc(owner, a.collateralMint, params.collateralUsdc);

  const positionId = await freshPositionId(pm.key, owner);
  const position = positionPda(pm.key, owner, positionId);
  const { ata: ownerCollateral, ix: ataIx } = createAtaIx(owner, a.collateralMint);
  const priceLimit = params.isLong ? pm.price * (1 + slip) : pm.price * (1 - slip);
  const openIx = await program.methods
    .openBandPosition(
      new BN(positionId),
      toMicro(params.collateralUsdc),
      toMicroFloor(maxBaseQty),
      params.isLong,
      toMicro(params.bandLow),
      toMicro(params.bandHigh),
      toMicro(priceLimit)
    )
    .accountsStrict({
      owner,
      config: configPda(),
      market: pm.key,
      vault: a.vault,
      ownerCollateral,
      position,
      systemProgram: SystemProgram.programId,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();

  const result = await execute([ataIx, ...(await syncIxs(program, pm)), openIx], owner, signer);
  return { ...result, positionId, positionAddress: position.toBase58() };
}

export async function closePosition(params: { wallet?: PublicKey; symbol: string; positionId: number }) {
  await ensureSeeded();
  const { owner, signer } = requireActor(params.wallet);
  const program = getProgram();
  const pm = await fetchPricedMarket(program, params.symbol);
  const position = positionPda(pm.key, owner, params.positionId);
  const pos = await program.account.bandPosition.fetchNullable(position);
  if (!pos) throw new RequestError(`Position #${params.positionId} not found for this account on ${params.symbol}`, 404);
  if (!pos.isOpen) throw new RequestError(`Position #${params.positionId} is already closed`);

  const { ata: ownerCollateral, ix: ataIx } = createAtaIx(owner, pm.account.collateralMint);
  const closeIx = await program.methods
    .closePosition()
    .accountsStrict({ owner, market: pm.key, vault: pm.account.vault, ownerCollateral, position, tokenProgram: TOKEN_PROGRAM_ID })
    .instruction();
  const result = await execute([ataIx, ...(await syncIxs(program, pm)), closeIx], owner, signer);
  return { ...result, positionId: params.positionId };
}

/** Landing-page quick trade: fixed size, band from the same formula as the app, demo trader only. */
export const TRY_COLLATERAL_USDC = 100;
export const TRY_LEVERAGES = [3, 5, 10] as const;

export async function tryOpen(params: { symbol: string; isLong: boolean; leverage: number }) {
  if (!TRY_LEVERAGES.includes(params.leverage as (typeof TRY_LEVERAGES)[number])) {
    throw new RequestError(`leverage must be one of ${TRY_LEVERAGES.join(", ")}`);
  }
  await ensureSeeded();
  const trader = requireTrader();
  const program = getProgram();
  const pm = await fetchPricedMarket(program, params.symbol);
  if (isPyth(pm.account) && nowSecs() - pm.priceUpdatedAt > pm.account.maxPriceAgeSecs) {
    throw new RequestError(`The ${params.symbol} price feed is refreshing, try again in a few seconds`, 503);
  }
  const leverage = Math.min(params.leverage, pm.account.maxLeverageBps / 10_000);

  // Keep the shared demo account stocked with test USDC so the button keeps working.
  const admin = serverKeys().admin;
  if (admin && (await getUsdcBalance(trader.publicKey, pm.account.collateralMint)) < TRY_COLLATERAL_USDC * 5) {
    await mintUsdc(admin, pm.account.collateralMint, trader.publicKey, 10_000).catch(() => undefined);
  }

  const { bandLow, bandHigh } = computeSmartBand(pm.price, params.isLong, leverage);
  const result = await openPosition({
    symbol: params.symbol,
    collateralUsdc: TRY_COLLATERAL_USDC,
    leverage,
    isLong: params.isLong,
    bandLow,
    bandHigh,
  });
  return {
    ...result,
    symbol: params.symbol,
    isLong: params.isLong,
    leverage,
    collateralUsdc: TRY_COLLATERAL_USDC,
    notional: TRY_COLLATERAL_USDC * leverage,
    entryPrice: pm.price,
    bandLow,
    bandHigh,
  };
}

export interface PositionCard {
  position: BandPositionView;
  leverage: number;
  cluster: Cluster;
  rpcUrl: string;
}

/** Everything a share card shows, read from the position account (closed positions stay on chain). */
/**
 * Looks a shared position up on the default network, then on mainnet, so a `/t/<address>` link
 * works for someone who never chose a network.
 */
export async function findPositionCard(address: string): Promise<PositionCard | null> {
  const onDefault = await runOnNetwork("default", () => getPositionCard(address));
  if (onDefault || !MAINNET_NETWORK?.configured) return onDefault;
  return runOnNetwork("mainnet", () => getPositionCard(address).catch(() => null));
}

async function getPositionCard(address: string): Promise<PositionCard | null> {
  let key: PublicKey;
  try {
    key = new PublicKey(address);
  } catch {
    return null;
  }
  const program = getProgram();
  const account = await program.account.bandPosition.fetchNullable(key).catch(() => null);
  if (!account) return null;
  const { priced, vaultInfos } = await loadMarkets(program);
  const i = priced.findIndex((pm) => pm.key.equals(account.market));
  if (i < 0) return null;
  const position = buildPositionView(key, account, buildMarketView(priced[i], vaultInfos[i]));
  const leverage = position.collateralDeposited > 0 ? (position.maxBaseQty * position.entryPrice) / position.collateralDeposited : 0;
  return { position, leverage, cluster: net().cluster, rpcUrl: publicRpcUrl() };
}

// ---------------------------------------------------------------------------
// LP vault
// ---------------------------------------------------------------------------

export async function depositLp(params: { wallet?: PublicKey; symbol: string; amountUsdc: number; slippageBps?: number }) {
  await ensureSeeded();
  const { owner, signer } = requireActor(params.wallet);
  const program = getProgram();
  const pm = await fetchPricedMarket(program, params.symbol);
  const a = pm.account;
  await requireAcceptingRisk(program, pm);
  if (!a.maxLpCollateral.isZero() && toUi(a.totalLpCollateral) + params.amountUsdc > toUi(a.maxLpCollateral)) {
    const room = Math.max(0, toUi(a.maxLpCollateral) - toUi(a.totalLpCollateral));
    throw new RequestError(`${params.symbol} LP capital is capped; ${formatUsd(room)} of room left`);
  }
  await requireUsdc(owner, a.collateralMint, params.amountUsdc);

  const value = lpValueAt(a, pm.price);
  const shares = toUi(a.totalLpShares);
  if (value <= 0) throw new RequestError(`${params.symbol} LP pool has no value to price new shares against`);
  const expectedShares = (params.amountUsdc * shares) / value;
  const minShares = expectedShares * (1 - slippageFrac(params.slippageBps));

  const { ata: providerCollateral, ix: ataIx } = createAtaIx(owner, a.collateralMint);
  const depositIx = await program.methods
    .depositLp(toMicro(params.amountUsdc), toMicroFloor(minShares))
    .accountsStrict({
      provider: owner,
      config: configPda(),
      market: pm.key,
      lpPosition: lpPositionPda(pm.key, owner),
      vault: a.vault,
      providerCollateral,
      tokenProgram: TOKEN_PROGRAM_ID,
      systemProgram: SystemProgram.programId,
    })
    .instruction();
  const result = await execute([ataIx, ...(await syncIxs(program, pm)), depositIx], owner, signer);
  return { ...result, amountUsdc: params.amountUsdc, sharesMinted: expectedShares };
}

export async function withdrawLp(params: { wallet?: PublicKey; symbol: string; amountUsdc?: number; all?: boolean; slippageBps?: number }) {
  await ensureSeeded();
  const { owner, signer } = requireActor(params.wallet);
  const program = getProgram();
  const pm = await fetchPricedMarket(program, params.symbol);
  const a = pm.account;
  const lpPosition = lpPositionPda(pm.key, owner);
  const lp = await program.account.lpPosition.fetchNullable(lpPosition);
  if (!lp || lp.shares.isZero()) throw new RequestError(`You have no LP shares in ${params.symbol}`);

  const totalShares = big(a.totalLpShares);
  const value = BigInt(Math.floor(lpValueAt(a, pm.price) * MICRO));
  const held = big(lp.shares);
  if (value <= BigInt(0)) throw new RequestError(`${params.symbol} LP pool has no value right now`);

  let shares = held;
  if (!params.all) {
    const wanted = BigInt(Math.round((params.amountUsdc ?? 0) * MICRO));
    shares = (wanted * totalShares + value - BigInt(1)) / value; // round up: receive at least the amount
    if (shares > held) shares = held;
  }
  if (shares <= BigInt(0)) throw new RequestError("Withdrawal amount is too small");

  const payout = (shares * value) / totalShares;
  const lpCash = big(a.totalLpCollateral);
  const maxSide = big(a.totalLongMaxQty) > big(a.totalShortMaxQty) ? big(a.totalLongMaxQty) : big(a.totalShortMaxQty);
  const priceMicro = BigInt(Math.round(pm.price * MICRO));
  const reserve = (((maxSide * priceMicro) / BigInt(MICRO)) * BigInt(a.minLpReserveBps)) / BigInt(10_000);
  if (payout > lpCash || lpCash - payout < reserve) {
    const maxOut = lpCash > reserve ? lpCash - reserve : BigInt(0);
    throw new RequestError(
      `Withdrawal would uncover open interest — at most ${formatUsd(Number(maxOut) / MICRO)} of LP capital can leave ${params.symbol} right now`
    );
  }
  const minOut = (Number(payout) / MICRO) * (1 - slippageFrac(params.slippageBps));

  const { ata: providerCollateral, ix: ataIx } = createAtaIx(owner, a.collateralMint);
  const withdrawIx = await program.methods
    .withdrawLp(new BN(shares.toString()), toMicroFloor(minOut))
    .accountsStrict({ provider: owner, market: pm.key, lpPosition, vault: a.vault, providerCollateral, tokenProgram: TOKEN_PROGRAM_ID })
    .instruction();
  const result = await execute([ataIx, ...(await syncIxs(program, pm)), withdrawIx], owner, signer);
  return { ...result, amountUsdc: Number(payout) / MICRO, sharesBurned: Number(shares) / MICRO };
}

// ---------------------------------------------------------------------------
// Faucet, oracle and keeper (server roles, never on mainnet)
// ---------------------------------------------------------------------------

async function requireConfig(program: WicklessProgram) {
  const config = await program.account.protocolConfig.fetchNullable(configPda());
  if (!config) throw new RequestError("The protocol is not initialized on this cluster", 503);
  return config;
}

/** Tops up SOL (when low) and mints test USDC to the demo trader or a connected wallet. */
export async function fundAccount(params: { wallet?: PublicKey; amountUsdc: number }) {
  await ensureSeeded();
  const admin = requireAdmin();
  const { owner } = requireActor(params.wallet);
  const config = await requireConfig(getProgram());
  let solAirdropped = await ensureSol(owner, 1, 2);
  if (!solAirdropped && params.wallet) solAirdropped = await sendFeeSol(admin, owner);
  try {
    await mintUsdc(admin, config.collateralMint, owner, params.amountUsdc);
  } catch {
    throw new RequestError("This deployment cannot mint test USDC", 403);
  }
  return { address: owner.toBase58(), amountUsdc: params.amountUsdc, solAirdropped };
}

/**
 * Keeper pass over every open position on a market: rebalance the ones whose last mark differs,
 * and settle the ones with no equity left so their collateral reaches LPs.
 */
async function crankMarket(market: PublicKey, mark: BN) {
  const keeper = requireTrader();
  const program = getProgram(keeper);
  const open = (
    await program.account.bandPosition.all([{ memcmp: { offset: POSITION_MARKET_OFFSET, bytes: market.toBase58() } }])
  ).filter((r) => r.account.isOpen && !r.account.lastMarkPrice.eq(mark));

  const results = await Promise.allSettled(
    open.map((r) =>
      program.methods.rebalanceBand().accountsStrict({ keeper: keeper.publicKey, market, position: r.publicKey }).rpc({ commitment: "confirmed" })
    )
  );
  const empty = (await program.account.bandPosition.fetchMultiple(open.map((r) => r.publicKey))).flatMap((p, i) =>
    p && p.isOpen && p.equity.isZero() ? [open[i].publicKey] : []
  );
  await Promise.allSettled(
    empty.map((position) =>
      program.methods.settleEmptyPosition().accountsStrict({ keeper: keeper.publicKey, market, position }).rpc({ commitment: "confirmed" })
    )
  );
  for (const r of results) if (r.status === "rejected") console.warn("Keeper rebalance failed:", r.reason);
  return {
    rebalancedCount: results.filter((r) => r.status === "fulfilled").length,
    failedCount: results.filter((r) => r.status === "rejected").length,
    settledCount: empty.length,
  };
}

/** Moves a manual market's price, then cranks every open position on it. */
export async function shockPriceAndRebalanceAll(params: { symbol: string; newPrice: number }) {
  await ensureSeeded();
  const admin = requireAdmin();
  const program = getProgram(admin);
  const pm = await fetchPricedMarket(program, params.symbol);
  if (isPyth(pm.account)) throw new RequestError(`${params.symbol} follows Pyth; its price can't be set by hand`, 409);
  const current = pm.price;
  if (params.newPrice < current / 100 || params.newPrice > current * 100) {
    throw new RequestError("A price move must stay within 100x of the current price");
  }
  const newMark = toMicro(params.newPrice);
  const oracleSig = await program.methods
    .updateOraclePrice(newMark)
    .accountsStrict({ admin: admin.publicKey, config: configPda(), market: pm.key })
    .rpc({ commitment: "confirmed" });
  return { oracleSig, ...(await crankMarket(pm.key, newMark)) };
}

// ---------------------------------------------------------------------------
// Wick replay (isolated manual market, demo keys only)
// ---------------------------------------------------------------------------

export type ReplayPresetId = "flash_wick" | "black_swan" | "short_squeeze";

const REPLAY_PRESETS: Record<
  ReplayPresetId,
  { title: string; isLong: boolean; entryPrice: number; bandLow: number; bandHigh: number; collateralUsdc: number; leverage: number; path: { label: string; price: number }[] }
> = {
  flash_wick: {
    title: "-17% flash wick and recovery, 5x long",
    isLong: true, entryPrice: 200, bandLow: 164, bandHigh: 180, collateralUsdc: 200, leverage: 5,
    path: [
      { label: "Entry", price: 200 },
      { label: "Band top", price: 180 },
      { label: "-12.5%", price: 175 },
      { label: "-15%", price: 170 },
      { label: "Low -17%", price: 166 },
      { label: "Rebound", price: 172 },
      { label: "Band top", price: 180 },
      { label: "Recovered", price: 196 },
    ],
  },
  black_swan: {
    title: "-26% crash through the band, 5x long",
    isLong: true, entryPrice: 200, bandLow: 164, bandHigh: 180, collateralUsdc: 200, leverage: 5,
    path: [
      { label: "Entry", price: 200 },
      { label: "Band top", price: 180 },
      { label: "-13%", price: 174 },
      { label: "Band floor", price: 164 },
      { label: "-21%", price: 158 },
      { label: "Low -26%", price: 148 },
    ],
  },
  short_squeeze: {
    title: "+14% squeeze and fade, 5x short",
    isLong: false, entryPrice: 200, bandLow: 216, bandHigh: 232, collateralUsdc: 200, leverage: 5,
    path: [
      { label: "Entry", price: 200 },
      { label: "Band edge", price: 216 },
      { label: "+12%", price: 224 },
      { label: "High +14%", price: 228 },
      { label: "Fade", price: 218 },
      { label: "Below band", price: 210 },
      { label: "Target", price: 190 },
    ],
  },
};

export async function runOnChainWickReplay(presetId: ReplayPresetId): Promise<WickReplayResult> {
  await ensureSeeded();
  const admin = requireAdmin();
  const trader = requireTrader();
  const connection = getConnection();
  const adminProg = getProgram(admin);
  const traderProg = getProgram(trader);
  const config = await requireConfig(adminProg);
  if (!config.manualOracleEnabled) throw new RequestError("The replay needs a manual-oracle build", 409);
  const mint = config.collateralMint;
  const traderUsdc = getAssociatedTokenAddressSync(mint, trader.publicKey);
  const preset = REPLAY_PRESETS[presetId];
  const market = marketPda(REPLAY_MARKET);
  const vault = vaultPda(market);

  // Every step sets the test price and acts on the position in ONE transaction. The market is
  // shared, so with separate transactions two visitors replaying at once would trade at each
  // other's prices; atomically, each run only ever sees its own.
  const priceIx = (price: number) =>
    adminProg.methods.updateOraclePrice(toMicro(price)).accountsStrict({ admin: admin.publicKey, config: configPda(), market }).instruction();

  if (!(await connection.getAccountInfo(market))) {
    if ((await getUsdcBalance(admin.publicKey, mint)) < 50_000) await mintUsdc(admin, mint, admin.publicKey, 100_000);
    await createManualMarket(admin, mint, {
      symbol: REPLAY_MARKET, oracle: "manual", initialPrice: preset.entryPrice, rebalanceFeeBps: 15, takerFeeBps: 5,
      maxLeverage: 15, minLpReserveBps: 2_000, maxPositionUsd: 0, maxOpenInterestUsd: 0, maxLpUsd: 0,
      maxPriceAgeSecs: 60, maxConfBps: 100, seedLpUsd: 50_000,
    });
  }
  if ((await getUsdcBalance(trader.publicKey, mint)) < preset.collateralUsdc) await mintUsdc(admin, mint, trader.publicKey, 5_000);

  const maxBaseQty = (preset.collateralUsdc * preset.leverage) / preset.entryPrice;
  const posId = await freshPositionId(market, trader.publicKey);
  const position = positionPda(market, trader.publicKey, posId);
  const openSig = await traderProg.methods
    .openBandPosition(new BN(posId), toMicro(preset.collateralUsdc), toMicroFloor(maxBaseQty), preset.isLong, toMicro(preset.bandLow), toMicro(preset.bandHigh), new BN(0))
    .accountsStrict({ owner: trader.publicKey, config: configPda(), market, vault, ownerCollateral: traderUsdc, position, systemProgram: SystemProgram.programId, tokenProgram: TOKEN_PROGRAM_ID })
    .preInstructions([await priceIx(preset.entryPrice)])
    .signers([admin])
    .rpc({ commitment: "confirmed" });
  const opened = await traderProg.account.bandPosition.fetch(position);

  // Standard perp for comparison: 5% maintenance margin on notional.
  const hardMaint = preset.collateralUsdc * preset.leverage * 0.05;
  const hardLiqPrice = preset.isLong
    ? preset.entryPrice - (preset.collateralUsdc - hardMaint) / maxBaseQty
    : preset.entryPrice + (preset.collateralUsdc - hardMaint) / maxBaseQty;

  let hardLiquidated = false;
  const ticks: WickReplayTick[] = [{
    step: 0,
    label: preset.path[0].label,
    price: preset.entryPrice,
    wicklessEquity: toUi(opened.equity),
    wicklessWeightPct: 100,
    wicklessQty: toUi(opened.activeBaseQty),
    hardPerpEquity: preset.collateralUsdc,
    hardPerpLiquidated: false,
    rebalanceFee: toUi(opened.takerFeesPaid),
    txSig: openSig,
  }];

  let prevFees = 0;
  for (let i = 1; i < preset.path.length; i++) {
    const pt = preset.path[i];
    const sig = await traderProg.methods
      .rebalanceBand()
      .accountsStrict({ keeper: trader.publicKey, market, position })
      .preInstructions([await priceIx(pt.price)])
      .signers([admin])
      .rpc({ commitment: "confirmed" });
    const p = await traderProg.account.bandPosition.fetch(position);
    const fees = toUi(p.rebalanceFeesPaid);
    const hardRaw = preset.collateralUsdc + maxBaseQty * (preset.isLong ? pt.price - preset.entryPrice : preset.entryPrice - pt.price);
    if ((preset.isLong && pt.price <= hardLiqPrice) || (!preset.isLong && pt.price >= hardLiqPrice) || hardRaw <= hardMaint) {
      hardLiquidated = true;
    }
    ticks.push({
      step: i,
      label: pt.label,
      price: pt.price,
      wicklessEquity: toUi(p.equity),
      wicklessWeightPct: computeBandWeightPct(pt.price, preset.bandLow, preset.bandHigh, preset.isLong),
      wicklessQty: toUi(p.activeBaseQty),
      hardPerpEquity: hardLiquidated ? 0 : Math.max(0, hardRaw),
      hardPerpLiquidated: hardLiquidated,
      rebalanceFee: fees - prevFees,
      txSig: sig,
    });
    prevFees = fees;
  }

  await traderProg.methods
    .closePosition()
    .accountsStrict({ owner: trader.publicKey, market, vault, ownerCollateral: traderUsdc, position, tokenProgram: TOKEN_PROGRAM_ID })
    .preInstructions([await priceIx(preset.path[preset.path.length - 1].price)])
    .signers([admin])
    .rpc({ commitment: "confirmed" });
  const closed = await traderProg.account.bandPosition.fetch(position);
  const last = ticks[ticks.length - 1];
  const payout = toUi(closed.equity);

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
    finalWicklessPayout: payout,
    finalHardPerpEquity: last.hardPerpEquity,
    wickSaved: hardLiquidated && payout > 0,
    ticks,
  };
}

// ---------------------------------------------------------------------------
// Solana Actions (Blinks)
// ---------------------------------------------------------------------------

/** Current settlement price of a listed market. */
export async function getMarketPrice(symbol: string): Promise<number> {
  await ensureSeeded();
  return (await fetchPricedMarket(getProgram(), symbol)).price;
}

/**
 * Test-USDC faucet as a transaction for `owner` to sign: the user pays the fee and the token
 * account rent; the server co-signs as mint authority. Only where the server key mints test USDC.
 */
export async function buildFaucetTransaction(owner: PublicKey, amountUsdc: number): Promise<string> {
  await ensureSeeded();
  const admin = requireAdmin();
  const config = await requireConfig(getProgram());
  const mint = config.collateralMint;
  const mintInfo = await getConnection().getAccountInfo(mint);
  if (!mintInfo || mintInfo.data.length < 36 || !new PublicKey(mintInfo.data.subarray(4, 36)).equals(admin.publicKey)) {
    throw new RequestError("This deployment cannot mint test USDC", 403);
  }
  const { ata, ix } = createAtaIx(owner, mint);
  const latest = await getConnection().getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: owner, ...latest }).add(
    ix,
    createMintToInstruction(mint, ata, admin.publicKey, BigInt(Math.round(amountUsdc * MICRO)))
  );
  tx.partialSign(admin);
  return tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
}
