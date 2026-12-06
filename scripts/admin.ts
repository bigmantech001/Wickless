// Wickless admin CLI.
//
//   npm run admin -- status                       [--url URL] [--cluster C]
//   npm run admin -- init-config --admin PUBKEY --mint MINT [--allow-any-mint]
//   npm run admin -- create-markets [--only SOL-PERP,BTC-PERP]
//   npm run admin -- pause | unpause
//   npm run admin -- pause-market SYMBOL | unpause-market SYMBOL
//   npm run admin -- update-market SYMBOL [--taker-fee-bps N] [--rebalance-fee-bps N] [--max-leverage X]
//        [--max-position-usd N] [--max-oi-usd N] [--max-lp-usd N] [--reserve-bps N] [--max-age N] [--max-conf-bps N]
//
// Common flags: --url (default $ANCHOR_PROVIDER_URL or http://127.0.0.1:8999; "devnet"/"mainnet-beta" work),
// --keypair (default $ANCHOR_WALLET or .wickless-keys/authority.json), --cluster to override inference.
// Every mutating command on mainnet-beta prints what it will do and needs --yes.
import { AccountLayout, MintLayout, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import {
  MAINNET_USDC_MINT,
  MARKET_SPECS,
  PYTH_FEEDS,
  type MarketSpec,
} from "../app/src/lib/market-specs";
import {
  PROGRAM_ID,
  big,
  configPda,
  errorReason,
  feedIdBytes,
  flagNumber,
  flagString,
  isPyth,
  lpPositionPda,
  lpValueMicro,
  marketPda,
  nowSecs,
  parseArgs,
  programDataPda,
  pushPythUpdates,
  readPythPrice,
  requireConfirmation,
  reserveRequiredMicro,
  setup,
  toMicro,
  toUi,
  usd,
  vaultPda,
  POSITION_MARKET_OFFSET,
  displayUrl,
  type Env,
  type MarketAccount,
  type ParsedArgs,
} from "./lib/common";

const USAGE = `Usage: npm run admin -- <command> [flags]
  status
  init-config --admin PUBKEY --mint MINT [--allow-any-mint]
  create-markets [--only SOL-PERP,...]
  pause | unpause
  pause-market SYMBOL | unpause-market SYMBOL
  update-market SYMBOL [--taker-fee-bps N] [--rebalance-fee-bps N] [--max-leverage X] [--max-position-usd N]
                       [--max-oi-usd N] [--max-lp-usd N] [--reserve-bps N] [--max-age N] [--max-conf-bps N]
Flags: --url URL --keypair PATH --cluster localnet|devnet|mainnet-beta --yes (mainnet) --priority-fee MICROLAMPORTS`;

const priorityFee = (args: ParsedArgs, env: Env) =>
  flagNumber(args, "priority-fee") ?? (env.cluster === "localnet" ? 0 : 20_000);

const capStr = (v: { toString(): string }) => (big(v) === BigInt(0) ? "none" : usd(toUi(v), 0));

async function requireAdminConfig(env: Env) {
  const config = await env.program.account.protocolConfig.fetchNullable(configPda());
  if (!config) throw new Error("Protocol config not initialized. Run: npm run admin -- init-config --admin <pubkey> --mint <mint>");
  if (!config.admin.equals(env.signer.publicKey)) {
    throw new Error(`Signer ${env.signer.publicKey.toBase58()} is not the protocol admin (${config.admin.toBase58()})`);
  }
  return config;
}

async function fetchMarket(env: Env, symbol: string) {
  const key = marketPda(symbol);
  const market = await env.program.account.perpMarket.fetchNullable(key);
  if (!market) throw new Error(`Market ${symbol} does not exist on ${env.cluster}`);
  return { key, market };
}

// ---------------------------------------------------------------------------
// status
// ---------------------------------------------------------------------------

async function status(env: Env) {
  const { connection, program } = env;
  console.log(`Cluster   ${env.cluster}  (${displayUrl(env.url)})`);
  console.log(`Program   ${PROGRAM_ID.toBase58()}`);
  console.log(`Signer    ${env.signer.publicKey.toBase58()}  ${(await connection.getBalance(env.signer.publicKey)) / 1e9} SOL`);

  const programData = await connection.getAccountInfo(programDataPda());
  if (!programData) {
    console.log("\nProgram is not deployed on this cluster.");
    return;
  }
  // ProgramData: u32 tag, u64 slot, Option<Pubkey> authority.
  const upgradeAuthority = programData.data[12] === 1 ? new PublicKey(programData.data.subarray(13, 45)).toBase58() : "none (immutable)";
  console.log(`Upgrade   ${upgradeAuthority}`);

  const config = await program.account.protocolConfig.fetchNullable(configPda());
  if (!config) {
    console.log("\nConfig    not initialized");
    return;
  }
  console.log(`\nConfig    ${configPda().toBase58()}`);
  console.log(`  admin           ${config.admin.toBase58()}${config.admin.equals(env.signer.publicKey) ? "  (signer)" : ""}`);
  console.log(`  collateral mint ${config.collateralMint.toBase58()}`);
  console.log(`  paused          ${config.paused}`);
  console.log(`  manual oracle   ${config.manualOracleEnabled}`);
  if (env.cluster === "mainnet-beta") {
    if (config.manualOracleEnabled) console.log("  !! manual-oracle build on mainnet: redeploy without the feature");
    if (!config.collateralMint.equals(new PublicKey(MAINNET_USDC_MINT))) console.log("  !! collateral mint is not mainnet USDC");
  }

  const markets = await program.account.perpMarket.all();
  if (markets.length === 0) console.log("\nNo markets.");
  const now = nowSecs();
  for (const { publicKey, account: m } of markets) {
    const pyth = isPyth(m);
    const [vaultInfo, oracleInfo] = await connection.getMultipleAccountsInfo([m.vault, pyth ? m.oracle : PublicKey.default]);
    const oracle = pyth ? readPythPrice(oracleInfo?.data, m.pythFeedId) : null;
    const price = oracle && oracle.publishTime > Number(m.lastUpdateTs) ? oracle.price : big(m.markPrice);
    const vault = vaultInfo ? AccountLayout.decode(vaultInfo.data).amount : BigInt(0);
    const expected = big(m.totalLpCollateral) + big(m.totalOpenCollateral);
    const lpValue = lpValueMicro(m, price);
    const reserve = reserveRequiredMicro(m, price);
    const open = await program.account.bandPosition.all([{ memcmp: { offset: POSITION_MARKET_OFFSET, bytes: publicKey.toBase58() } }]);
    const openCount = open.filter((p) => p.account.isOpen).length;

    console.log(`\n${m.symbol}  ${publicKey.toBase58()}${m.paused ? "  [PAUSED]" : ""}`);
    if (pyth) {
      const age = oracle ? now - oracle.publishTime : null;
      console.log(`  oracle    Pyth ${m.oracle.toBase58()}  feed ${Buffer.from(m.pythFeedId).toString("hex").slice(0, 12)}…`);
      console.log(
        `  price     oracle ${oracle ? usd(toUi(oracle.price), 4) : "unreadable"}  age ${age ?? "?"}s (max ${m.maxPriceAgeSecs}s)` +
          `${age !== null && age > m.maxPriceAgeSecs ? "  STALE" : ""}  ·  stored mark ${usd(toUi(m.markPrice), 4)} (${now - Number(m.lastUpdateTs)}s ago)`
      );
      if (oracle) console.log(`  conf      ${((Number(oracle.conf) / Number(oracle.price)) * 10_000).toFixed(1)} bps (max ${m.maxConfBps})`);
    } else {
      console.log(`  oracle    manual  mark ${usd(toUi(m.markPrice), 4)}`);
    }
    console.log(
      `  params    taker ${m.takerFeeBps} bps · rebalance ${m.rebalanceFeeBps} bps · max ${m.maxLeverageBps / 10_000}x · reserve ${m.minLpReserveBps / 100}%`
    );
    console.log(`  caps      position ${capStr(m.maxPositionNotional)} · open interest ${capStr(m.maxOpenNotional)} · LP ${capStr(m.maxLpCollateral)}`);
    console.log(
      `  LP        collateral ${usd(toUi(m.totalLpCollateral))} · value ${usd(toUi(lpValue))} · shares ${toUi(m.totalLpShares).toFixed(2)}` +
        ` · reserve ${usd(toUi(reserve))}${big(m.totalLpCollateral) < reserve ? "  UNDER RESERVE" : ""}`
    );
    console.log(
      `  book      ${openCount} open · long ${toUi(m.totalLongQty)} (max ${toUi(m.totalLongMaxQty)}) · short ${toUi(m.totalShortQty)} (max ${toUi(m.totalShortMaxQty)})` +
        ` · open collateral ${usd(toUi(m.totalOpenCollateral))} · equity ${usd(toUi(m.totalOpenEquity))}`
    );
    console.log(
      `  vault     ${usd(toUi(vault))} ${vault === expected ? "== LP + open collateral ✓" : `!= LP + open collateral ${usd(toUi(expected))} ✗`}`
    );
    console.log(
      `  activity  ${m.totalPositions.toString()} positions · ${m.rebalanceCount.toString()} rebalances · ${m.wickSavesCount.toString()} wick saves · fees ${usd(toUi(m.totalFeesCollected))}`
    );
  }

  const listed = new Set(markets.map((m) => m.account.symbol));
  const missing = MARKET_SPECS[env.cluster].filter((s) => !listed.has(s.symbol)).map((s) => s.symbol);
  if (missing.length) console.log(`\nNot yet created (${env.cluster} spec): ${missing.join(", ")}`);
}

// ---------------------------------------------------------------------------
// init-config
// ---------------------------------------------------------------------------

async function initConfig(env: Env, args: ParsedArgs) {
  const adminStr = flagString(args, "admin");
  const mintStr = flagString(args, "mint");
  if (!adminStr || !mintStr) throw new Error("init-config needs --admin PUBKEY and --mint MINT");
  const admin = new PublicKey(adminStr);
  const mint = new PublicKey(mintStr);
  if (env.cluster === "mainnet-beta" && !mint.equals(new PublicKey(MAINNET_USDC_MINT)) && args.flags["allow-any-mint"] !== true) {
    throw new Error(`On mainnet the collateral mint must be USDC (${MAINNET_USDC_MINT}); pass --allow-any-mint to override`);
  }
  if (await env.connection.getAccountInfo(configPda())) throw new Error("Config already exists (it can only be created once)");
  const mintInfo = await env.connection.getAccountInfo(mint);
  if (!mintInfo) throw new Error(`Mint ${mint.toBase58()} not found`);
  const decimals = MintLayout.decode(mintInfo.data).decimals;
  if (decimals !== 6) throw new Error(`Collateral mint must have 6 decimals (has ${decimals})`);

  requireConfirmation(args, env.cluster, [
    `initialize_config  config ${configPda().toBase58()}`,
    `admin            ${admin.toBase58()}`,
    `collateral mint  ${mint.toBase58()}`,
    `upgrade authority (signer) ${env.signer.publicKey.toBase58()}`,
  ]);
  const sig = await env.program.methods
    .initializeConfig(admin)
    .accountsStrict({
      upgradeAuthority: env.signer.publicKey,
      config: configPda(),
      collateralMint: mint,
      program: PROGRAM_ID,
      programData: programDataPda(),
      systemProgram: SystemProgram.programId,
    })
    .rpc({ commitment: "confirmed" });
  console.log(`Config initialized: ${sig}`);
}

// ---------------------------------------------------------------------------
// create-markets
// ---------------------------------------------------------------------------

function marketParams(spec: MarketSpec) {
  return {
    symbol: spec.symbol,
    oracleSource: spec.oracle === "pyth" ? { pyth: {} } : { manual: {} },
    pythFeedId: spec.oracle === "pyth" ? feedIdBytes(PYTH_FEEDS[spec.base].feedId) : new Array(32).fill(0),
    initialPrice: toMicro(spec.oracle === "manual" ? spec.initialPrice ?? 0 : 0),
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

async function createMarkets(env: Env, args: ParsedArgs) {
  const config = await requireAdminConfig(env);
  const only = flagString(args, "only")?.split(",").map((s) => s.trim()).filter(Boolean);
  const specs = MARKET_SPECS[env.cluster].filter((s) => !only || only.includes(s.symbol));
  if (only) {
    const unknown = only.filter((s) => !MARKET_SPECS[env.cluster].some((m) => m.symbol === s));
    if (unknown.length) throw new Error(`Not in the ${env.cluster} spec: ${unknown.join(", ")}`);
  }
  const infos = await env.connection.getMultipleAccountsInfo(specs.map((s) => marketPda(s.symbol)));
  const todo = specs.filter((_, i) => !infos[i]);
  for (const s of specs.filter((_, i) => infos[i])) console.log(`${s.symbol}: already exists, skipping`);
  if (todo.length === 0) return;

  if (todo.some((s) => s.oracle === "manual") && !config.manualOracleEnabled) {
    throw new Error("The spec has manual-oracle markets but this program build has manual oracles disabled");
  }
  const adminAta = getAssociatedTokenAddressSync(config.collateralMint, env.signer.publicKey);
  const ataInfo = await env.connection.getAccountInfo(adminAta);
  const balance = ataInfo ? toUi(AccountLayout.decode(ataInfo.data).amount) : 0;
  const needed = todo.reduce((sum, s) => sum + s.seedLpUsd, 0);
  if (balance < needed) {
    throw new Error(`Admin collateral account ${adminAta.toBase58()} holds ${usd(balance)}; seeding ${todo.length} market(s) needs ${usd(needed)}`);
  }

  requireConfirmation(
    args,
    env.cluster,
    todo.map(
      (s) =>
        `create ${s.symbol}: ${s.oracle}${s.oracle === "pyth" ? ` ${PYTH_FEEDS[s.base].account}` : ""}, ${s.maxLeverage}x, taker ${s.takerFeeBps} bps, ` +
        `rebalance ${s.rebalanceFeeBps} bps, reserve ${s.minLpReserveBps / 100}%, caps position ${usd(s.maxPositionUsd, 0)} / OI ${usd(s.maxOpenInterestUsd, 0)} / LP ${usd(s.maxLpUsd, 0)}, ` +
        `max age ${s.maxPriceAgeSecs}s, conf ${s.maxConfBps} bps, seed LP ${usd(s.seedLpUsd, 0)} (1 USDC locked)`
    )
  );

  // Pyth markets read the oracle at creation: make sure the sponsored feeds are fresh first.
  const pythSpecs = todo.filter((s) => s.oracle === "pyth");
  if (pythSpecs.length) {
    const oracleInfos = await env.connection.getMultipleAccountsInfo(pythSpecs.map((s) => new PublicKey(PYTH_FEEDS[s.base].account)));
    const stale = pythSpecs.filter((s, i) => {
      const p = readPythPrice(oracleInfos[i]?.data, feedIdBytes(PYTH_FEEDS[s.base].feedId));
      return !p || nowSecs() - p.publishTime > s.maxPriceAgeSecs / 2;
    });
    if (stale.length) {
      if (env.cluster === "localnet") {
        throw new Error(`Pyth feeds ${stale.map((s) => s.base).join(", ")} are missing or stale on localnet; restart it with npm run localnet`);
      }
      console.log(`Refreshing Pyth feeds: ${stale.map((s) => s.base).join(", ")}`);
      const sigs = await pushPythUpdates(env.connection, env.signer, stale.map((s) => PYTH_FEEDS[s.base].feedId), priorityFee(args, env));
      console.log(`  pushed in ${sigs.length} tx(s): ${sigs[sigs.length - 1]}`);
    }
  }

  for (const spec of todo) {
    const market = marketPda(spec.symbol);
    try {
      const sig = await env.program.methods
        .initializeMarket(marketParams(spec) as never)
        .accountsStrict({
          admin: env.signer.publicKey,
          config: configPda(),
          market,
          collateralMint: config.collateralMint,
          vault: vaultPda(market),
          adminCollateral: adminAta,
          adminLpPosition: lpPositionPda(market, env.signer.publicKey),
          oracle: spec.oracle === "pyth" ? new PublicKey(PYTH_FEEDS[spec.base].account) : SystemProgram.programId,
          systemProgram: SystemProgram.programId,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .rpc({ commitment: "confirmed" });
      console.log(`${spec.symbol}: created ${market.toBase58()}  ${sig}`);
    } catch (err) {
      console.error(`${spec.symbol}: failed — ${errorReason(err)}`);
      process.exitCode = 1;
    }
  }
}

// ---------------------------------------------------------------------------
// pause / update-market
// ---------------------------------------------------------------------------

async function setProtocolPaused(env: Env, args: ParsedArgs, paused: boolean) {
  const config = await requireAdminConfig(env);
  if (config.paused === paused) {
    console.log(`Protocol already ${paused ? "paused" : "unpaused"}`);
    return;
  }
  requireConfirmation(args, env.cluster, [`set_paused(${paused}) on ${configPda().toBase58()}`]);
  const sig = await env.program.methods
    .setPaused(paused)
    .accountsStrict({ admin: env.signer.publicKey, config: configPda() })
    .rpc({ commitment: "confirmed" });
  console.log(`Protocol ${paused ? "paused" : "unpaused"}: ${sig}`);
}

type UpdateParams = {
  rebalanceFeeBps: number | null;
  takerFeeBps: number | null;
  maxLeverageBps: number | null;
  minLpReserveBps: number | null;
  maxPositionNotional: ReturnType<typeof toMicro> | null;
  maxOpenNotional: ReturnType<typeof toMicro> | null;
  maxLpCollateral: ReturnType<typeof toMicro> | null;
  maxPriceAgeSecs: number | null;
  maxConfBps: number | null;
  paused: boolean | null;
};

const EMPTY_UPDATE: UpdateParams = {
  rebalanceFeeBps: null,
  takerFeeBps: null,
  maxLeverageBps: null,
  minLpReserveBps: null,
  maxPositionNotional: null,
  maxOpenNotional: null,
  maxLpCollateral: null,
  maxPriceAgeSecs: null,
  maxConfBps: null,
  paused: null,
};

function describeUpdate(m: MarketAccount, p: UpdateParams): string[] {
  const lines: string[] = [];
  const diff = (name: string, before: string, after: string) => lines.push(`${name}: ${before} -> ${after}`);
  if (p.takerFeeBps !== null) diff("taker fee", `${m.takerFeeBps} bps`, `${p.takerFeeBps} bps`);
  if (p.rebalanceFeeBps !== null) diff("rebalance fee", `${m.rebalanceFeeBps} bps`, `${p.rebalanceFeeBps} bps`);
  if (p.maxLeverageBps !== null) diff("max leverage", `${m.maxLeverageBps / 10_000}x`, `${p.maxLeverageBps / 10_000}x`);
  if (p.minLpReserveBps !== null) diff("LP reserve", `${m.minLpReserveBps / 100}%`, `${p.minLpReserveBps / 100}%`);
  if (p.maxPositionNotional !== null) diff("position cap", capStr(m.maxPositionNotional), capStr(p.maxPositionNotional));
  if (p.maxOpenNotional !== null) diff("open interest cap", capStr(m.maxOpenNotional), capStr(p.maxOpenNotional));
  if (p.maxLpCollateral !== null) diff("LP cap", capStr(m.maxLpCollateral), capStr(p.maxLpCollateral));
  if (p.maxPriceAgeSecs !== null) diff("max price age", `${m.maxPriceAgeSecs}s`, `${p.maxPriceAgeSecs}s`);
  if (p.maxConfBps !== null) diff("max confidence", `${m.maxConfBps} bps`, `${p.maxConfBps} bps`);
  if (p.paused !== null) diff("paused", String(m.paused), String(p.paused));
  return lines;
}

async function updateMarket(env: Env, args: ParsedArgs, symbol: string | undefined, fixed?: Partial<UpdateParams>) {
  if (!symbol) throw new Error("Give a market symbol, e.g. SOL-PERP");
  await requireAdminConfig(env);
  const { key, market } = await fetchMarket(env, symbol);
  const int = (name: string) => {
    const v = flagNumber(args, name);
    if (v !== undefined && !Number.isInteger(v)) throw new Error(`--${name} must be an integer`);
    return v ?? null;
  };
  const usdFlag = (name: string) => {
    const v = flagNumber(args, name);
    return v === undefined ? null : toMicro(v);
  };
  const lev = flagNumber(args, "max-leverage");
  const params: UpdateParams = fixed
    ? { ...EMPTY_UPDATE, ...fixed }
    : {
        takerFeeBps: int("taker-fee-bps"),
        rebalanceFeeBps: int("rebalance-fee-bps"),
        maxLeverageBps: lev === undefined ? null : Math.round(lev * 10_000),
        minLpReserveBps: int("reserve-bps"),
        maxPositionNotional: usdFlag("max-position-usd"),
        maxOpenNotional: usdFlag("max-oi-usd"),
        maxLpCollateral: usdFlag("max-lp-usd"),
        maxPriceAgeSecs: int("max-age"),
        maxConfBps: int("max-conf-bps"),
        paused: null,
      };
  const changes = describeUpdate(market, params);
  if (changes.length === 0) throw new Error(`Nothing to update.\n${USAGE}`);
  requireConfirmation(args, env.cluster, [`update_market ${symbol} (${key.toBase58()})`, ...changes]);
  const sig = await env.program.methods
    .updateMarket(params as never)
    .accountsStrict({ admin: env.signer.publicKey, config: configPda(), market: key })
    .rpc({ commitment: "confirmed" });
  console.log(`${symbol} updated: ${sig}`);
  for (const c of changes) console.log(`  ${c}`);
}

// ---------------------------------------------------------------------------

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const [command, symbol] = args.positional;
  if (!command || command === "help" || args.flags.help) {
    console.log(USAGE);
    return;
  }
  const env = setup(args);
  switch (command) {
    case "status":
      return status(env);
    case "init-config":
      return initConfig(env, args);
    case "create-markets":
      return createMarkets(env, args);
    case "pause":
      return setProtocolPaused(env, args, true);
    case "unpause":
      return setProtocolPaused(env, args, false);
    case "pause-market":
      return updateMarket(env, args, symbol, { paused: true });
    case "unpause-market":
      return updateMarket(env, args, symbol, { paused: false });
    case "update-market":
      return updateMarket(env, args, symbol);
    default:
      throw new Error(`Unknown command "${command}"\n${USAGE}`);
  }
}

main().catch((err) => {
  console.error(`Error: ${errorReason(err)}`);
  process.exit(1);
});
