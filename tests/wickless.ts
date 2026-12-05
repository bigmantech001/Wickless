import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import type { Wickless } from "../target/types/wickless";
import wicklessIdl from "../target/idl/wickless.json";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotent,
  createMint,
  getAccount,
  getMint,
  mintTo,
} from "@solana/spl-token";
import { Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram } from "@solana/web3.js";
import BN from "bn.js";
import { assert } from "chai";

// Run against a validator started by `npm run localnet` (manual-oracle build + Pyth fixture),
// with ANCHOR_WALLET = .wickless-keys/authority.json (upgrade authority and protocol admin).

const PROGRAM_ID = new PublicKey(wicklessIdl.address);
const BPF_LOADER_UPGRADEABLE = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const PYTH_SOL_USD = new PublicKey("7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE");
const SOL_USD_FEED = Array.from(
  Buffer.from("ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d", "hex")
);
const BTC_USD_FEED = Array.from(
  Buffer.from("e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43", "hex")
);

const usd = (v: number) => new BN(Math.round(v * 1_000_000));
const ui = (v: { toString(): string }) => Number(v.toString()) / 1_000_000;
const pda = (...seeds: (Buffer | Uint8Array)[]) =>
  PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
const configPda = pda(Buffer.from("wickless_config"));
const marketPda = (symbol: string) => pda(Buffer.from("wickless_market"), Buffer.from(symbol));
const vaultPda = (market: PublicKey) => pda(Buffer.from("wickless_vault"), market.toBuffer());
const lpPositionPda = (market: PublicKey, provider: PublicKey) =>
  pda(Buffer.from("wickless_lp"), market.toBuffer(), provider.toBuffer());
const positionPda = (market: PublicKey, owner: PublicKey, id: number) =>
  pda(
    Buffer.from("wickless_position"),
    market.toBuffer(),
    owner.toBuffer(),
    new BN(id).toArrayLike(Buffer, "le", 8)
  );

async function expectError(promise: Promise<unknown>, code: string) {
  try {
    await promise;
  } catch (err) {
    const text = `${String(err)} ${((err as { logs?: string[] }).logs ?? []).join(" ")}`;
    assert.include(text, code, `expected ${code}, got: ${text.slice(0, 400)}`);
    return;
  }
  assert.fail(`expected the transaction to fail with ${code}`);
}

describe("Wickless soft-liquidation band perps", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = new Program<Wickless>(wicklessIdl as Wickless, provider);
  const admin = (provider.wallet as anchor.Wallet).payer;
  const connection = provider.connection;
  const run = Date.now().toString().slice(-5);

  let usdcMint: PublicKey;
  const alice = Keypair.generate();
  const bob = Keypair.generate();
  const keeper = Keypair.generate();
  const mallory = Keypair.generate();
  const usdc = new Map<string, PublicKey>();
  const ata = (kp: Keypair | PublicKey) =>
    usdc.get((kp instanceof Keypair ? kp.publicKey : kp).toBase58())!;

  // --- instruction helpers -------------------------------------------------

  type MarketOverrides = Partial<{
    oracleSource: { manual: Record<string, never> } | { pyth: Record<string, never> };
    pythFeedId: number[];
    initialPrice: BN;
    maxPriceAgeSecs: number;
    maxConfBps: number;
    rebalanceFeeBps: number;
    takerFeeBps: number;
    maxLeverageBps: number;
    minLpReserveBps: number;
    maxPositionNotional: BN;
    maxOpenNotional: BN;
    maxLpCollateral: BN;
    initialLpUsdc: BN;
  }>;

  function createMarket(symbol: string, o: MarketOverrides = {}, signer = admin, oracle?: PublicKey) {
    const market = marketPda(symbol);
    const params = {
      symbol,
      oracleSource: { manual: {} },
      pythFeedId: new Array(32).fill(0),
      initialPrice: usd(200),
      maxPriceAgeSecs: 60,
      maxConfBps: 100,
      rebalanceFeeBps: 15,
      takerFeeBps: 5,
      maxLeverageBps: 150_000,
      minLpReserveBps: 2_000,
      maxPositionNotional: new BN(0),
      maxOpenNotional: new BN(0),
      maxLpCollateral: new BN(0),
      initialLpUsdc: usd(50_000),
      ...o,
    };
    return program.methods
      .initializeMarket(params as never)
      .accountsStrict({
        admin: signer.publicKey,
        config: configPda,
        market,
        collateralMint: usdcMint,
        vault: vaultPda(market),
        adminCollateral: ata(signer),
        adminLpPosition: lpPositionPda(market, signer.publicKey),
        oracle: oracle ?? SystemProgram.programId,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers(signer === admin ? [] : [signer])
      .rpc();
  }

  const setPrice = (symbol: string, price: number) =>
    program.methods
      .updateOraclePrice(usd(price))
      .accountsStrict({ admin: admin.publicKey, config: configPda, market: marketPda(symbol) })
      .rpc();

  const syncIx = (symbol: string) =>
    program.methods.syncPrice().accountsStrict({ market: marketPda(symbol), oracle: PYTH_SOL_USD }).instruction();

  function open(
    owner: Keypair,
    symbol: string,
    id: number,
    a: { collateral: number; qty: number; isLong: boolean; low: number; high: number; priceLimit?: number },
    pre: anchor.web3.TransactionInstruction[] = []
  ) {
    const market = marketPda(symbol);
    return program.methods
      .openBandPosition(
        new BN(id),
        usd(a.collateral),
        usd(a.qty),
        a.isLong,
        usd(a.low),
        usd(a.high),
        usd(a.priceLimit ?? 0)
      )
      .accountsStrict({
        owner: owner.publicKey,
        config: configPda,
        market,
        vault: vaultPda(market),
        ownerCollateral: ata(owner),
        position: positionPda(market, owner.publicKey, id),
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .preInstructions(pre)
      .signers([owner])
      .rpc();
  }

  function close(owner: Keypair, symbol: string, id: number, pre: anchor.web3.TransactionInstruction[] = []) {
    const market = marketPda(symbol);
    return program.methods
      .closePosition()
      .accountsStrict({
        owner: owner.publicKey,
        market,
        vault: vaultPda(market),
        ownerCollateral: ata(owner),
        position: positionPda(market, owner.publicKey, id),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .preInstructions(pre)
      .signers([owner])
      .rpc();
  }

  const rebalance = (symbol: string, owner: Keypair, id: number) =>
    program.methods
      .rebalanceBand()
      .accountsStrict({
        keeper: keeper.publicKey,
        market: marketPda(symbol),
        position: positionPda(marketPda(symbol), owner.publicKey, id),
      })
      .signers([keeper])
      .rpc();

  const settleEmpty = (symbol: string, owner: Keypair, id: number) =>
    program.methods
      .settleEmptyPosition()
      .accountsStrict({
        keeper: keeper.publicKey,
        market: marketPda(symbol),
        position: positionPda(marketPda(symbol), owner.publicKey, id),
      })
      .signers([keeper])
      .rpc();

  function deposit(provider: Keypair, symbol: string, amount: number, minShares = 0) {
    const market = marketPda(symbol);
    return program.methods
      .depositLp(usd(amount), usd(minShares))
      .accountsStrict({
        provider: provider.publicKey,
        config: configPda,
        market,
        lpPosition: lpPositionPda(market, provider.publicKey),
        vault: vaultPda(market),
        providerCollateral: ata(provider),
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([provider])
      .rpc();
  }

  function withdraw(provider: Keypair, symbol: string, shares: BN, minOut = new BN(0)) {
    const market = marketPda(symbol);
    return program.methods
      .withdrawLp(shares, minOut)
      .accountsStrict({
        provider: provider.publicKey,
        market,
        lpPosition: lpPositionPda(market, provider.publicKey),
        vault: vaultPda(market),
        providerCollateral: ata(provider),
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers(provider === admin ? [] : [provider])
      .rpc();
  }

  const updateMarket = (symbol: string, p: Record<string, unknown>) =>
    program.methods
      .updateMarket({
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
        ...p,
      } as never)
      .accountsStrict({ admin: admin.publicKey, config: configPda, market: marketPda(symbol) })
      .rpc();

  const setPaused = (paused: boolean) =>
    program.methods.setPaused(paused).accountsStrict({ admin: admin.publicKey, config: configPda }).rpc();

  const fetchMarket = (symbol: string) => program.account.perpMarket.fetch(marketPda(symbol));
  const fetchPosition = (symbol: string, owner: Keypair, id: number) =>
    program.account.bandPosition.fetch(positionPda(marketPda(symbol), owner.publicKey, id));

  /** The vault holds exactly LP cash plus open traders' collateral. */
  async function assertVaultInvariant(symbol: string) {
    const m = await fetchMarket(symbol);
    const vault = await getAccount(connection, m.vault);
    assert.equal(
      vault.amount.toString(),
      m.totalLpCollateral.add(m.totalOpenCollateral).toString(),
      `${symbol}: vault != LP collateral + open collateral`
    );
  }

  // --- setup -----------------------------------------------------------------

  before(async () => {
    const airdrop = async (to: PublicKey, sol: number) =>
      connection.confirmTransaction(await connection.requestAirdrop(to, sol * LAMPORTS_PER_SOL), "confirmed");
    if ((await connection.getBalance(admin.publicKey)) < 20 * LAMPORTS_PER_SOL) await airdrop(admin.publicKey, 100);
    for (const kp of [alice, bob, keeper, mallory]) await airdrop(kp.publicKey, 5);

    const programData = PublicKey.findProgramAddressSync([PROGRAM_ID.toBuffer()], BPF_LOADER_UPGRADEABLE)[0];
    const existing = await program.account.protocolConfig.fetchNullable(configPda);
    if (existing) {
      assert.isTrue(existing.admin.equals(admin.publicKey), "ANCHOR_WALLET must be the protocol admin");
      usdcMint = existing.collateralMint;
      const mint = await getMint(connection, usdcMint);
      assert.isTrue(mint.mintAuthority?.equals(admin.publicKey), "admin must be the localnet USDC mint authority");
    } else {
      usdcMint = await createMint(connection, admin, admin.publicKey, null, 6);
      // Only the upgrade authority may create the config.
      await expectError(
        program.methods
          .initializeConfig(mallory.publicKey)
          .accountsStrict({
            upgradeAuthority: mallory.publicKey,
            config: configPda,
            collateralMint: usdcMint,
            program: PROGRAM_ID,
            programData,
            systemProgram: SystemProgram.programId,
          })
          .signers([mallory])
          .rpc(),
        "Unauthorized"
      );
      await program.methods
        .initializeConfig(admin.publicKey)
        .accountsStrict({
          upgradeAuthority: admin.publicKey,
          config: configPda,
          collateralMint: usdcMint,
          program: PROGRAM_ID,
          programData,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
    }
    const config = await program.account.protocolConfig.fetch(configPda);
    assert.isTrue(config.manualOracleEnabled, "tests need the manual-oracle build (npm run localnet)");
    if (config.paused) await setPaused(false);

    for (const [kp, amount] of [
      [admin, 2_000_000],
      [alice, 50_000],
      [bob, 100_000],
      [mallory, 1_000],
    ] as const) {
      const account = await createAssociatedTokenAccountIdempotent(connection, admin, usdcMint, kp.publicKey);
      usdc.set(kp.publicKey.toBase58(), account);
      await mintTo(connection, admin, usdcMint, account, admin, amount * 1_000_000);
    }
  });

  // --- tests -------------------------------------------------------------------

  it("only the admin creates markets, with bounded parameters and dead LP shares", async () => {
    await expectError(createMarket(`MAL-${run}`, {}, mallory), "Unauthorized");
    await expectError(createMarket(`BAD-${run}`, { takerFeeBps: 500 }), "InvalidMarketParams");
    await expectError(createMarket(`LEV-${run}`, { maxLeverageBps: 5_000 }), "InvalidMarketParams");

    const symbol = `SOL-W${run}`;
    await createMarket(symbol);
    const m = await fetchMarket(symbol);
    const lp = await program.account.lpPosition.fetch(lpPositionPda(marketPda(symbol), admin.publicKey));
    assert.equal(ui(m.totalLpShares), 50_000);
    assert.equal(ui(lp.shares), 49_999, "1 USDC of shares is locked forever");
    await assertVaultInvariant(symbol);
  });

  it("rejects unsafe or too-narrow bands, survives a -17% wick and pays out settled equity", async () => {
    const symbol = `SOL-W${run}`;
    await setPrice(symbol, 200);

    await expectError(
      open(alice, symbol, 90, { collateral: 200, qty: 15, isLong: true, low: 150, high: 190 }),
      "BandSolvencyExceeded"
    );
    await expectError(
      open(alice, symbol, 91, { collateral: 200, qty: 5, isLong: true, low: 179.5, high: 180 }),
      "BandTooNarrow"
    );
    await expectError(
      open(alice, symbol, 92, { collateral: 200, qty: 5, isLong: true, low: 164, high: 180, priceLimit: 199 }),
      "PriceLimitExceeded"
    );

    await open(alice, symbol, 1, { collateral: 200, qty: 5, isLong: true, low: 164, high: 180 });
    let pos = await fetchPosition(symbol, alice, 1);
    assert.equal(ui(pos.takerFeesPaid), 0.5, "5 bps on $1,000");
    assert.equal(ui(pos.equity), 199.5);

    const weights: number[] = [];
    for (const price of [180, 175, 170, 166, 172, 180, 196]) {
      await setPrice(symbol, price);
      await rebalance(symbol, alice, 1);
      pos = await fetchPosition(symbol, alice, 1);
      weights.push(ui(pos.activeBaseQty) / ui(pos.maxBaseQty));
    }
    assert.isBelow(Math.min(...weights), 0.2, "exposure scaled down near the bottom of the band");
    assert.isAbove(ui(pos.equity), 120, "position survived the wick with most of its equity");

    const before = await getAccount(connection, ata(alice));
    await close(alice, symbol, 1);
    const after = await getAccount(connection, ata(alice));
    pos = await fetchPosition(symbol, alice, 1);
    assert.isFalse(pos.isOpen);
    assert.equal((after.amount - before.amount).toString(), pos.equity.toString(), "payout kept on the account");
    console.log(`      -17% wick payout: $${ui(pos.equity).toFixed(2)} of $200 (hard-liquidation perp: $0)`);
    await assertVaultInvariant(symbol);
  });

  it("protects a short through a +14% squeeze", async () => {
    const symbol = `SOL-W${run}`;
    await setPrice(symbol, 200);
    await open(alice, symbol, 2, { collateral: 200, qty: 5, isLong: false, low: 216, high: 232 });
    for (const price of [216, 224, 228, 220, 210, 190]) {
      await setPrice(symbol, price);
      await rebalance(symbol, alice, 2);
    }
    const pos = await fetchPosition(symbol, alice, 2);
    assert.isAbove(ui(pos.equity), 200, "rode the fade to a profit");
    await close(alice, symbol, 2);
    await assertVaultInvariant(symbol);
  });

  it("prices LP shares at value including open positions' PnL, with slippage and reserve checks", async () => {
    const symbol = `SOL-W${run}`;
    await setPrice(symbol, 200);
    // A trader is up $100 unrealized: new LP capital must not be able to buy that profit cheaply.
    await open(alice, symbol, 3, { collateral: 1_000, qty: 10, isLong: true, low: 150, high: 170 });
    await setPrice(symbol, 210);

    const m = await fetchMarket(symbol);
    const lpCash = ui(m.totalLpCollateral);
    const value = lpCash + ui(m.totalOpenCollateral) - ui(m.totalOpenEquity) - (10 * 210 - 10 * 200);
    const expectedShares = (10_000 * ui(m.totalLpShares)) / value;

    await expectError(deposit(bob, symbol, 10_000, expectedShares * 1.01), "SlippageExceeded");
    await deposit(bob, symbol, 10_000, expectedShares * 0.999);
    const bobLp = await program.account.lpPosition.fetch(lpPositionPda(marketPda(symbol), bob.publicKey));
    assert.closeTo(ui(bobLp.shares), expectedShares, 0.01);
    assert.isAbove(ui(bobLp.shares), 10_000 * (ui(m.totalLpShares) / (lpCash + 0.5)), "trader profit priced in");

    await expectError(withdraw(bob, symbol, bobLp.shares.addn(1)), "InsufficientShares");
    const half = bobLp.shares.divn(2);
    await expectError(withdraw(bob, symbol, half, usd(6_000)), "SlippageExceeded");
    const before = await getAccount(connection, ata(bob));
    await withdraw(bob, symbol, half);
    const after = await getAccount(connection, ata(bob));
    assert.closeTo(Number(after.amount - before.amount) / 1e6, 5_000, 0.01, "redeems at the same value");

    await close(alice, symbol, 3);
    await assertVaultInvariant(symbol);
  });

  it("caps open interest by LP capital and never pays winners from other traders' collateral", async () => {
    const symbol = `CAP-${run}`;
    await createMarket(symbol, { initialLpUsdc: usd(2_000), takerFeeBps: 0, rebalanceFeeBps: 0 });

    // 50 SOL long at $200 = $10,000 full-size notional; 20% reserve = $2,000 = all LP capital.
    await open(alice, symbol, 1, { collateral: 1_000, qty: 50, isLong: true, low: 180, high: 190 });
    await expectError(
      open(bob, symbol, 1, { collateral: 1_000, qty: 1, isLong: true, low: 180, high: 190 }),
      "OpenInterestCapExceeded"
    );
    // A smaller opposite side fits: the reserve tracks the larger side.
    await open(bob, symbol, 2, { collateral: 1_000, qty: 20, isLong: false, low: 220, high: 230 });
    await expectError(settleEmpty(symbol, bob, 2), "PositionNotEmpty");

    // +50% with no keeper cranks: alice is up $5,000 on paper; LPs only have $2,000.
    await setPrice(symbol, 300);
    const before = await getAccount(connection, ata(alice));
    await close(alice, symbol, 1);
    const paid = Number((await getAccount(connection, ata(alice))).amount - before.amount) / 1e6;
    assert.equal(paid, 3_000, "payout capped at collateral + LP capital");

    const m = await fetchMarket(symbol);
    assert.equal(ui(m.totalLpCollateral), 0);
    const vault = await getAccount(connection, m.vault);
    assert.equal(Number(vault.amount) / 1e6, 1_000, "bob's collateral is untouched");
    await assertVaultInvariant(symbol);

    // Bob's short gapped through its band without cranks: equity is gone. Anyone can settle it.
    await settleEmpty(symbol, bob, 2);
    const settled = await fetchPosition(symbol, bob, 2);
    assert.isFalse(settled.isOpen);
    assert.equal(ui((await fetchMarket(symbol)).totalLpCollateral), 1_000, "collateral reached LPs");
    await assertVaultInvariant(symbol);
  });

  it("holds back LP withdrawals that would uncover open interest", async () => {
    const symbol = `RSV-${run}`;
    await createMarket(symbol, { initialLpUsdc: usd(10_000) });
    await open(alice, symbol, 1, { collateral: 1_000, qty: 50, isLong: true, low: 180, high: 190 });
    // Price walks down through the band: active size reaches 0, but the position can re-lever
    // to 50 SOL if price recovers, so the reserve still counts its full size.
    for (const price of [189, 186, 183, 180, 175]) {
      await setPrice(symbol, price);
      await rebalance(symbol, alice, 1);
    }
    const pos = await fetchPosition(symbol, alice, 1);
    assert.equal(ui(pos.activeBaseQty), 0);
    assert.isAbove(ui(pos.equity), 100, "the band de-levered before the equity was gone");

    // Reserve = 20% x 50 SOL x $175 = $1,750 of the $10,000 LP cash.
    const m = await fetchMarket(symbol);
    const value = ui(m.totalLpCollateral) + ui(m.totalOpenCollateral) - ui(m.totalOpenEquity);
    const sharesFor = (amount: number) => usd((amount * ui(m.totalLpShares)) / value);
    await expectError(withdraw(admin, symbol, sharesFor(9_000)), "LpReserveBreached");
    await withdraw(admin, symbol, sharesFor(5_000));
    await close(alice, symbol, 1);
    await assertVaultInvariant(symbol);
  });

  it("pauses new risk while exits keep working", async () => {
    const symbol = `SOL-W${run}`;
    await setPrice(symbol, 200);
    await open(alice, symbol, 4, { collateral: 200, qty: 5, isLong: true, low: 164, high: 180 });

    await setPaused(true);
    await expectError(
      open(alice, symbol, 5, { collateral: 200, qty: 5, isLong: true, low: 164, high: 180 }),
      "ProtocolPaused"
    );
    await expectError(deposit(bob, symbol, 100), "ProtocolPaused");
    await close(alice, symbol, 4);
    await setPaused(false);

    await updateMarket(symbol, { paused: true });
    await expectError(
      open(alice, symbol, 6, { collateral: 200, qty: 5, isLong: true, low: 164, high: 180 }),
      "MarketPaused"
    );
    await updateMarket(symbol, { paused: false });
    await expectError(updateMarket(symbol, { maxLeverageBps: 900_000 }), "InvalidMarketParams");
    await assertVaultInvariant(symbol);
  });

  it("reads Pyth prices: verifies the account, rejects admin prices and stale marks", async function () {
    const fixture = await connection.getAccountInfo(PYTH_SOL_USD);
    if (!fixture) this.skip();
    const publishTime = Number(fixture!.data.readBigInt64LE(93));
    const age = Math.floor(Date.now() / 1000) - publishTime;
    if (age > 3_000) {
      console.log(`      skipped: the Pyth fixture is ${age}s old; restart npm run localnet`);
      this.skip();
    }

    const symbol = `SOLP-${run}`;
    const pyth = { oracleSource: { pyth: {} }, pythFeedId: SOL_USD_FEED, maxPriceAgeSecs: 3_600 };
    await expectError(createMarket(`BTCP-${run}`, { ...pyth, pythFeedId: BTC_USD_FEED }, admin, PYTH_SOL_USD), "OracleMismatch");
    await expectError(createMarket(`FAKE-${run}`, pyth, admin, keeper.publicKey), "OracleMismatch");
    await createMarket(symbol, pyth, admin, PYTH_SOL_USD);

    const m = await fetchMarket(symbol);
    assert.equal(ui(m.markPrice), 200, "mark read from the Pyth account");
    assert.isTrue(m.oracle.equals(PYTH_SOL_USD));
    await expectError(setPrice(symbol, 150), "OracleMismatch");

    await open(alice, symbol, 1, { collateral: 200, qty: 5, isLong: true, low: 164, high: 180 }, [await syncIx(symbol)]);
    await close(alice, symbol, 1, [await syncIx(symbol)]);

    await updateMarket(symbol, { maxPriceAgeSecs: 5 });
    await new Promise((r) => setTimeout(r, 6_000));
    await expectError(
      open(alice, symbol, 2, { collateral: 200, qty: 5, isLong: true, low: 164, high: 180 }, [await syncIx(symbol)]),
      "StalePrice"
    );
    await assertVaultInvariant(symbol);
  });
});
