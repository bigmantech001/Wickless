import type { Metadata } from "next";
import { C, DocPage, H2, Ledger, Note, P, Table } from "../../../components/docs/prose";

export const metadata: Metadata = { title: "Program reference" };

const ERRORS: [number, string, string][] = [
  [6000, "MathOverflow", "Math overflow"],
  [6001, "ZeroAmount", "Amount must be greater than zero"],
  [6002, "SymbolTooLong", "Symbol must be 1-16 bytes"],
  [6003, "InvalidPrice", "Invalid oracle or mark price"],
  [6004, "InvalidBandBounds", "Band bounds invalid for position direction"],
  [6005, "BandSolvencyExceeded", "Band worst-case crash loss exceeds 92% collateral buffer — tighten band or reduce leverage"],
  [6006, "MaxLeverageExceeded", "Leverage exceeds market maximum"],
  [6007, "PositionClosed", "Position is already closed"],
  [6008, "Unauthorized", "Unauthorized caller"],
  [6009, "InsufficientVaultLiquidity", "Insufficient vault liquidity for payout"],
  [6010, "RebalanceNotNeeded", "No rebalance needed at current price"],
  [6011, "InsufficientShares", "Not enough LP shares"],
  [6012, "LpReserveBreached", "Withdrawal would leave LP capital below the open-interest reserve"],
  [6013, "LpPoolInsolvent", "LP pool has outstanding shares but no value"],
  [6014, "ProtocolPaused", "Protocol is paused for new positions and deposits"],
  [6015, "MarketPaused", "Market is paused for new positions and deposits"],
  [6016, "StalePrice", "Oracle price is too old; refresh it before trading"],
  [6017, "OracleMismatch", "Oracle account does not match this market"],
  [6018, "OracleInvalid", "Oracle account data is invalid"],
  [6019, "OracleNotVerified", "Oracle update is not fully verified"],
  [6020, "OracleConfidenceTooWide", "Oracle confidence interval is too wide"],
  [6021, "ManualOracleDisabled", "This build does not allow admin-set prices"],
  [6022, "InvalidMarketParams", "Market parameters are out of bounds"],
  [6023, "InvalidCollateralMint", "Collateral mint must be the protocol's 6-decimal collateral token"],
  [6024, "PositionTooLarge", "Position exceeds the market's maximum size"],
  [6025, "OpenInterestCapExceeded", "Not enough LP capital to back this much open interest"],
  [6026, "LpCapExceeded", "Deposit would exceed the LP vault cap"],
  [6027, "PriceLimitExceeded", "Mark price moved past your price limit"],
  [6028, "SlippageExceeded", "Result is below your minimum"],
  [6029, "BandTooNarrow", "Band is narrower than the 0.5% minimum width"],
  [6030, "PositionNotEmpty", "Position still has equity; only its owner can close it"],
];

export default function Page() {
  return (
    <DocPage
      href="/docs/program"
      sources={[
        "programs/wickless/src/lib.rs",
        "programs/wickless/src/state.rs",
        "programs/wickless/src/constants.rs",
        "programs/wickless/src/errors.rs",
        "programs/wickless/src/instructions/",
      ]}
      lead={
        <>
          <strong>One Anchor program holds every market, position and pool; this chapter lists everything it exposes.</strong> All
          amounts and prices are integers with six decimals, all rates are basis points, and every bound below is a constant in the
          source, not a setting.
        </>
      }
    >
      <H2 id="identity" n="7.1" title="Identity" />
      <Ledger
        rows={[
          ["Program id", "AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH (devnet and localnet)"],
          ["Deployed", "Solana devnet since 2026-12-06, built with manual-oracle (config.manual_oracle_enabled = true). Not on mainnet"],
          ["Upgrade authority and admin (devnet)", "9WsviqHUMftkVGQ68qE3YThKdkCFbqew2xmjMaYGaRbe"],
          ["Collateral (devnet)", "Test USDC, mint 2WmEDaY9Bs3DSdGnGhMeEC9gqvSmK1ckBYhJ7hNJ9PY1; the admin key is its mint authority"],
          ["Binary format (devnet)", "SBPF v3; devnet no longer loads v0 programs (see Run it yourself)"],
          ["Framework", "Anchor 0.31.1"],
          ["Crate", "wickless 0.1.0, overflow checks on in release"],
          ["Cargo feature", "manual-oracle: admin-set prices; in the localnet and devnet builds, never in a mainnet build"],
          ["Collateral", "6-decimal SPL token (USDC on mainnet)"],
          ["Pyth receiver", "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ"],
        ]}
      />
      <Table
        label="pda seeds"
        head={["Account", "Seeds"]}
        minWidth={520}
        rows={[
          ["Config", '"wickless_config"'],
          ["Market", '"wickless_market" + symbol'],
          ["Vault", '"wickless_vault" + market (token account whose authority is the market PDA)'],
          ["Position", '"wickless_position" + market + owner + position_id (u64 LE)'],
          ["LP position", '"wickless_lp" + market + provider'],
        ]}
      />

      <H2 id="instructions" n="7.2" title="Instructions" />
      <Table
        head={["Instruction", "Signer", "What it does"]}
        minWidth={720}
        rows={[
          ["initialize_config", "upgrade authority", "One time: sets the admin and the 6-decimal collateral mint, records whether this build allows admin prices"],
          ["set_paused", "admin", "Pauses or resumes new positions and LP deposits protocol-wide"],
          ["set_admin", "admin + new admin", "Hands the admin role to another key; both sign"],
          ["initialize_market", "admin", "Creates a market, its vault and the admin's seed LP position; checks the oracle and every parameter bound"],
          ["update_market", "admin", "Changes fees, leverage, reserve, caps, oracle tolerances or the market pause, within bounds"],
          ["sync_price", "anyone", "Copies a newer, fully verified Pyth price into the market; ignores wide-confidence updates"],
          ["update_oracle_price", "admin", "Sets the price of a test-oracle market; manual-oracle builds only"],
          ["deposit_lp", "provider", "Adds USDC to the pool for shares, with a minimum shares out"],
          ["withdraw_lp", "provider", "Burns shares for USDC, with a minimum amount out; must leave the reserve"],
          ["open_band_position", "owner", "Opens a position with collateral, size, side, band and a price limit; runs the band checks"],
          ["rebalance_band", "anyone", "Settles profit or loss, resizes the position to w(P), charges the rebalance fee"],
          ["close_position", "owner", "Settles at the mark, charges the taker fee and pays out, capped by the payout limit"],
          ["settle_empty_position", "anyone", "Closes a position whose equity is zero, returning its collateral to LPs"],
        ]}
      />
      <P>
        Events: <C>ConfigUpdated</C>, <C>MarketUpdated</C>, <C>LpDeposited</C>, <C>LpWithdrawn</C>, <C>PositionOpened</C>,{" "}
        <C>BandRebalanced</C>, <C>PositionClosed</C>.
      </P>

      <H2 id="accounts" n="7.3" title="Accounts" />
      <Table
        head={["Account", "Key fields"]}
        minWidth={640}
        rows={[
          ["ProtocolConfig", "admin, collateral_mint, paused, manual_oracle_enabled"],
          [
            "PerpMarket",
            "symbol, oracle_source (Manual | Pyth), pyth_feed_id, mark_price, last_update_ts, fees, max leverage, reserve, caps, LP collateral and shares, long and short totals, rebalance_count, wick_saves_count",
          ],
          [
            "BandPosition",
            "owner, is_long, collateral_deposited, equity, max_base_qty, active_base_qty, entry_price, last_mark_price, band_low, band_high, min_weight_bps_seen, fees paid, is_open",
          ],
          ["LpPosition", "provider, market, shares, total_deposited, total_withdrawn"],
        ]}
      />

      <H2 id="limits" n="7.4" title="Hard limits" />
      <Table
        head={["Constant", "Value", "Meaning"]}
        minWidth={560}
        rows={[
          ["MAX_BAND_RISK_BPS", "9,200", "Worst case through the band at most 92% of collateral"],
          ["MIN_BAND_WIDTH_BPS", "50", "Band at least 0.5% of the entry price"],
          ["MAX_TAKER_FEE_BPS", "100", "Taker fee at most 1%"],
          ["MAX_REBALANCE_FEE_BPS", "100", "Rebalance fee at most 1%"],
          ["MIN / MAX_LEVERAGE_BPS", "10,000 / 500,000", "Market maximum leverage between 1x and 50x"],
          ["MIN / MAX_LP_RESERVE_BPS", "500 / 10,000", "Reserve between 5% and 100% of full-size open interest"],
          ["MIN / MAX_PRICE_AGE_SECS", "5 / 3,600", "Pyth staleness window"],
          ["MAX_CONF_BPS", "1,000", "Pyth confidence tolerance at most 10%"],
          ["DEAD_LP_SHARES", "1,000,000", "1 USDC of shares locked at market creation"],
          ["MAX_SYMBOL_LEN", "16", "Market symbol length in bytes"],
        ]}
      />

      <H2 id="errors" n="7.5" title="Errors" />
      <Table head={["Code", "Name", "Message"]} minWidth={640} rows={ERRORS.map(([c, n, m]) => [String(c), n, m])} />

      <H2 id="admin" n="7.6" title="Admin powers, and what pause does" />
      <P>
        The admin can create markets, tune parameters inside the bounds above, pause the protocol or a single market, rotate the admin
        key, and on manual-oracle builds (localnet and devnet) set test prices. No instruction lets the admin move a user&apos;s collateral or the vault&apos;s funds.
      </P>
      <P>
        Pause blocks only <C>open_band_position</C> and <C>deposit_lp</C>. Closing, rebalancing, settling, withdrawing and{" "}
        <C>sync_price</C> never check it, so users can always leave.
      </P>
      <Note tone="risk" label="upgrade authority">
        Whoever holds the program&apos;s upgrade authority can replace the program. On devnet that is one key,{" "}
        <C>9Wsvi…aRbe</C>, which is also the protocol admin and the test-USDC mint authority. The README&apos;s mainnet runbook moves
        the authority to a Squads multisig after deployment.
      </Note>
    </DocPage>
  );
}
