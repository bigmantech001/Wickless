import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Wickless } from "../target/types/wickless";
import wicklessIdl from "../target/idl/wickless.json";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotent,
  createMint,
  getAccount,
  mintTo,
} from "@solana/spl-token";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
} from "@solana/web3.js";
import BN from "bn.js";
import { assert } from "chai";

const WICKLESS_ID = new PublicKey(wicklessIdl.address);

function marketPda(symbol: string) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("wickless_market"), Buffer.from(symbol)],
    WICKLESS_ID
  )[0];
}
function vaultPda(market: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("wickless_vault"), market.toBuffer()],
    WICKLESS_ID
  )[0];
}
function lpPoolPda(market: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("wickless_lp_pool"), market.toBuffer()],
    WICKLESS_ID
  )[0];
}
function lpPositionPda(market: PublicKey, provider: PublicKey) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("wickless_lp"), market.toBuffer(), provider.toBuffer()],
    WICKLESS_ID
  )[0];
}
function positionPda(market: PublicKey, owner: PublicKey, positionId: number) {
  return PublicKey.findProgramAddressSync(
    [
      Buffer.from("wickless_position"),
      market.toBuffer(),
      owner.toBuffer(),
      new BN(positionId).toArrayLike(Buffer, "le", 8),
    ],
    WICKLESS_ID
  )[0];
}

describe("Wickless Soft-Liquidation Band Perpetuals", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = new Program<Wickless>(wicklessIdl as any, provider);
  const authority = (provider.wallet as anchor.Wallet).payer;

  const symbol = `SOL-W${Date.now().toString().slice(-4)}`;
  let usdcMint: PublicKey;
  let authUsdc: PublicKey;
  let alice: Keypair;
  let aliceUsdc: PublicKey;
  let bob: Keypair;
  let bobUsdc: PublicKey;
  let keeper: Keypair;

  before(async () => {
    alice = Keypair.generate();
    bob = Keypair.generate();
    keeper = Keypair.generate();
    for (const kp of [alice, bob, keeper]) {
      const sig = await provider.connection.requestAirdrop(
        kp.publicKey,
        5 * LAMPORTS_PER_SOL
      );
      await provider.connection.confirmTransaction(sig, "confirmed");
    }

    usdcMint = await createMint(
      provider.connection,
      authority,
      authority.publicKey,
      null,
      6
    );
    authUsdc = await createAssociatedTokenAccountIdempotent(
      provider.connection,
      authority,
      usdcMint,
      authority.publicKey
    );
    aliceUsdc = await createAssociatedTokenAccountIdempotent(
      provider.connection,
      authority,
      usdcMint,
      alice.publicKey
    );
    await mintTo(
      provider.connection,
      authority,
      usdcMint,
      authUsdc,
      authority,
      100_000 * 1_000_000
    );
    await mintTo(
      provider.connection,
      authority,
      usdcMint,
      aliceUsdc,
      authority,
      5_000 * 1_000_000
    );
    bobUsdc = await createAssociatedTokenAccountIdempotent(
      provider.connection,
      authority,
      usdcMint,
      bob.publicKey
    );
    await mintTo(
      provider.connection,
      authority,
      usdcMint,
      bobUsdc,
      authority,
      10_000 * 1_000_000
    );
  });

  it("Rejects unsafe bands, survives a -17% flash wick + bounce via permissionless keeper rebalances, and pays out equity", async () => {
    const mPda = marketPda(symbol);
    const vPda = vaultPda(mPda);

    // 1. Initialize SOL-PERP at $200, 15 bps rebalance spread, 15x max leverage, $50,000 LP vault
    await program.methods
      .initializeMarket(
        symbol,
        new BN(200_000_000),
        15,
        150_000,
        new BN(50_000 * 1_000_000)
      )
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
      .rpc();

    // 1b. Create the LP share ledger; the authority owns the $50,000 seed as 1:1 shares
    await program.methods
      .initializeLpPool()
      .accountsStrict({
        authority: authority.publicKey,
        market: mPda,
        lpPool: lpPoolPda(mPda),
        authorityLpPosition: lpPositionPda(mPda, authority.publicKey),
        systemProgram: SystemProgram.programId,
      })
      .rpc();
    const pool = await program.account.lpPool.fetch(lpPoolPda(mPda));
    assert.equal(Number(pool.totalShares), 50_000 * 1_000_000);

    // 2. Verify unsafe band [$130, $150] on 5x Long is rejected on-chain
    const badPosPda = positionPda(mPda, alice.publicKey, 99);
    let rejected = false;
    try {
      await program.methods
        .openBandPosition(
          new BN(99),
          new BN(200_000_000),
          new BN(5_000_000),
          true,
          new BN(130_000_000),
          new BN(150_000_000)
        )
        .accountsStrict({
          owner: alice.publicKey,
          market: mPda,
          vault: vPda,
          ownerCollateral: aliceUsdc,
          position: badPosPda,
          systemProgram: SystemProgram.programId,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([alice])
        .rpc();
    } catch {
      rejected = true;
    }
    assert.isTrue(rejected, "Unsafe band exceeding 92% crash risk must reject");

    // 3. Open valid 5x Long SOL ($200 collateral, 5.0 SOL @ $200 = $1,000 notional) with band [$164, $180]
    const posPda = positionPda(mPda, alice.publicKey, 1);
    await program.methods
      .openBandPosition(
        new BN(1),
        new BN(200_000_000),
        new BN(5_000_000),
        true,
        new BN(164_000_000),
        new BN(180_000_000)
      )
      .accountsStrict({
        owner: alice.publicKey,
        market: mPda,
        vault: vPda,
        ownerCollateral: aliceUsdc,
        position: posPda,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([alice])
      .rpc();

    // 4. Simulate Flash Wick path ($200 -> $180 -> $175 -> $170 -> $166 -> $172 -> $180 -> $196)
    const wickTicks = [180, 175, 170, 166, 172, 180, 196];
    for (const usd of wickTicks) {
      await program.methods
        .updateOraclePrice(new BN(usd * 1_000_000))
        .accountsStrict({ authority: authority.publicKey, market: mPda })
        .rpc();

      await program.methods
        .rebalanceBand()
        .accountsStrict({
          keeper: keeper.publicKey,
          market: mPda,
          position: posPda,
        })
        .signers([keeper])
        .rpc();

      const pState = await program.account.bandPosition.fetch(posPda);
      console.log(
        `  Tick $${usd}: equity=$${(Number(pState.equity) / 1e6).toFixed(2)}, active=${(Number(pState.activeBaseQty) / 1e6).toFixed(2)} SOL`
      );
    }

    const marketAfter = await program.account.perpMarket.fetch(mPda);
    const posAfter = await program.account.bandPosition.fetch(posPda);
    assert.equal(Number(marketAfter.wickSavesCount), 1, "Market should record 1 wick save");
    assert.equal(Number(posAfter.activeBaseQty), 5_000_000, "Position should re-enter to 100% size on bounce");

    // 5. Close position and verify Alice recovers > $145 USDC (vs $0 liquidated on Hard Perp DEX)
    const usdcBefore = Number((await getAccount(provider.connection, aliceUsdc)).amount);
    await program.methods
      .closePosition()
      .accountsStrict({
        owner: alice.publicKey,
        market: mPda,
        vault: vPda,
        ownerCollateral: aliceUsdc,
        position: posPda,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([alice])
      .rpc();

    const usdcAfter = Number((await getAccount(provider.connection, aliceUsdc)).amount);
    const payout = (usdcAfter - usdcBefore) / 1e6;
    console.log(`  Final Zero-Wick Payout after -17% flash crash & bounce: $${payout.toFixed(2)} USDC (Hard Perp: $0.00)`);
    assert.isAbove(payout, 145);

    const closed = await program.account.bandPosition.fetch(posPda);
    assert.isFalse(closed.isOpen);
    assert.equal(
      Number(closed.equity),
      usdcAfter - usdcBefore,
      "Closed position keeps its settled payout"
    );
  });

  it("Supports Short Soft-Band Perps cleanly ($200 entry, band [$216, $232])", async () => {
    const mPda = marketPda(symbol);
    const vPda = vaultPda(mPda);

    await program.methods
      .updateOraclePrice(new BN(200_000_000))
      .accountsStrict({ authority: authority.publicKey, market: mPda })
      .rpc();

    const shortPos = positionPda(mPda, alice.publicKey, 2);
    await program.methods
      .openBandPosition(
        new BN(2),
        new BN(200_000_000),
        new BN(5_000_000),
        false,
        new BN(216_000_000),
        new BN(232_000_000)
      )
      .accountsStrict({
        owner: alice.publicKey,
        market: mPda,
        vault: vPda,
        ownerCollateral: aliceUsdc,
        position: shortPos,
        systemProgram: SystemProgram.programId,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([alice])
      .rpc();

    // Short squeeze wick up to $228 then drops to $190
    for (const usd of [216, 224, 228, 220, 210, 190]) {
      await program.methods
        .updateOraclePrice(new BN(usd * 1_000_000))
        .accountsStrict({ authority: authority.publicKey, market: mPda })
        .rpc();
      await program.methods
        .rebalanceBand()
        .accountsStrict({
          keeper: keeper.publicKey,
          market: mPda,
          position: shortPos,
        })
        .signers([keeper])
        .rpc();
    }

    const posState = await program.account.bandPosition.fetch(shortPos);
    assert.isAbove(Number(posState.equity), 200_000_000, "Survived squeeze wick and rode drop to profit!");
  });

  it("Mints LP shares at NAV, redeems them pro-rata, and enforces the open-interest reserve", async () => {
    const mPda = marketPda(symbol);
    const vPda = vaultPda(mPda);
    const poolPda = lpPoolPda(mPda);
    const bobLp = lpPositionPda(mPda, bob.publicKey);
    const authLp = lpPositionPda(mPda, authority.publicKey);

    // Bob deposits $1,000 at the current share price (LP earned Alice's long losses + fees)
    const marketBefore = await program.account.perpMarket.fetch(mPda);
    const poolBefore = await program.account.lpPool.fetch(poolPda);
    const deposit = 1_000 * 1_000_000;
    const expectedShares =
      (BigInt(deposit) * BigInt(poolBefore.totalShares.toString())) /
      BigInt(marketBefore.totalLpCollateral.toString());

    await program.methods
      .depositLp(new BN(deposit))
      .accountsStrict({
        provider: bob.publicKey,
        market: mPda,
        lpPool: poolPda,
        lpPosition: bobLp,
        vault: vPda,
        providerCollateral: bobUsdc,
        tokenProgram: TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .signers([bob])
      .rpc();

    const bobPos = await program.account.lpPosition.fetch(bobLp);
    assert.equal(bobPos.shares.toString(), expectedShares.toString());
    assert.isTrue(
      expectedShares < BigInt(deposit),
      "Shares are priced above 1:1 after LP earned trader losses"
    );

    // Bob redeems every share and gets his $1,000 back (within rounding)
    const bobBefore = Number((await getAccount(provider.connection, bobUsdc)).amount);
    await program.methods
      .withdrawLp(bobPos.shares)
      .accountsStrict({
        provider: bob.publicKey,
        market: mPda,
        lpPool: poolPda,
        lpPosition: bobLp,
        vault: vPda,
        providerCollateral: bobUsdc,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([bob])
      .rpc();
    const bobAfter = Number((await getAccount(provider.connection, bobUsdc)).amount);
    const redeemed = bobAfter - bobBefore;
    assert.isAtMost(redeemed, deposit);
    assert.isAtLeast(redeemed, deposit - 2);

    // Alice's short is still open, so the authority cannot drain the whole vault
    const authPos = await program.account.lpPosition.fetch(authLp);
    let reserveBlocked = false;
    try {
      await program.methods
        .withdrawLp(authPos.shares)
        .accountsStrict({
          provider: authority.publicKey,
          market: mPda,
          lpPool: poolPda,
          lpPosition: authLp,
          vault: vPda,
          providerCollateral: authUsdc,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .rpc();
    } catch (err) {
      reserveBlocked = String(err).includes("LpReserveBreached");
    }
    assert.isTrue(reserveBlocked, "Full withdrawal must be blocked by the open-interest reserve");

    // Bob cannot burn shares he does not own
    let overdrawBlocked = false;
    try {
      await program.methods
        .withdrawLp(new BN(1))
        .accountsStrict({
          provider: bob.publicKey,
          market: mPda,
          lpPool: poolPda,
          lpPosition: bobLp,
          vault: vPda,
          providerCollateral: bobUsdc,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([bob])
        .rpc();
    } catch (err) {
      overdrawBlocked = String(err).includes("InsufficientShares");
    }
    assert.isTrue(overdrawBlocked, "Withdrawing more shares than held must fail");
  });
});
