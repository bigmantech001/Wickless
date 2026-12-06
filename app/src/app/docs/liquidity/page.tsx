import type { Metadata } from "next";
import { A, C, DocPage, H2, Note, P, Pre, Table, UL } from "../../../components/docs/prose";

export const metadata: Metadata = { title: "Liquidity and keepers" };

export default function Page() {
  return (
    <DocPage
      href="/docs/liquidity"
      sources={[
        "programs/wickless/src/math.rs",
        "programs/wickless/src/instructions/deposit_lp.rs",
        "programs/wickless/src/instructions/withdraw_lp.rs",
        "scripts/keeper.ts",
      ]}
      lead={
        <>
          <strong>Each market has one liquidity pool, and it takes the other side of every trade.</strong> LPs earn every fee the market
          charges and lose when traders win. Keepers are whoever calls the rebalance instruction; the bot in this repo does it for free,
          paying only the network fee.
        </>
      }
    >
      <H2 id="pool" n="4.1" title="The pool is the counterparty" />
      <P>
        A market&apos;s vault holds LP capital and every open position&apos;s collateral. The pool&apos;s value counts open positions
        at the oracle price without looping over them, using running totals of long and short size and their settled notional:
      </P>
      <Pre label="compute_lp_value">{`lp_value = (lp_collateral + open_collateral)
         - open_equity
         - unsettled trader PnL at the mark          clamped to [0, cash]

share price = lp_value / total_lp_shares`}</Pre>
      <P>
        Because unrealised trader profit is already subtracted, nobody can deposit or withdraw at a stale value while positions are
        moving. When a market is created, 1 USDC of shares is locked forever (<C>DEAD_LP_SHARES</C>) so the share price cannot be
        manipulated from an empty pool.
      </P>

      <H2 id="flows" n="4.2" title="Deposits and withdrawals" />
      <UL>
        <li>
          <strong>Deposit</strong> (<C>deposit_lp</C>): shares = amount times total shares divided by pool value. You set{" "}
          <C>min_shares_out</C>; the app derives it from your slippage, and a worse result fails with <C>SlippageExceeded</C>.
        </li>
        <li>
          <strong>Withdraw</strong> (<C>withdraw_lp</C>): amount = shares times pool value divided by total shares, rounded down, paid
          from realised LP collateral. It must leave the reserve in place, otherwise <C>LpReserveBreached</C>.
        </li>
        <li>
          <strong>Reserve</strong>: LP collateral must cover <C>min_lp_reserve_bps</C> of the larger side&apos;s{" "}
          <strong>full-size</strong> notional, 20% on the localnet and devnet markets and 50% on the mainnet specs. Full size, not current size, because
          bands re-lever when price recovers. The same check stops new positions with <C>OpenInterestCapExceeded</C>.
        </li>
      </UL>
      <P>
        The <A href="/app?tab=liquidity">Liquidity tab</A> shows each pool&apos;s value, share price, utilisation and how much can be
        withdrawn right now.
      </P>

      <H2 id="caps" n="4.3" title="Caps and the payout limit" />
      <Table
        head={["Limit", "Where", "Effect"]}
        minWidth={600}
        rows={[
          ["max_position_notional", "per position, full size", "PositionTooLarge"],
          ["max_open_notional", "larger side, full size", "OpenInterestCapExceeded"],
          ["max_lp_collateral", "total LP deposits", "LpCapExceeded"],
          ["payout cap", "close_position", "A winner receives at most their collateral plus realised LP collateral"],
        ]}
      />
      <P>Zero means no cap. The mainnet specs set all three; the demo markets set none.</P>

      <H2 id="fees" n="4.4" title="Where fees go" />
      <P>
        Taker fees on open and close and rebalance fees on every resize stay in the vault and accrue to LPs. There is{" "}
        <strong>no keeper reward</strong> and <strong>no funding rate</strong> anywhere in the program.
      </P>

      <H2 id="keeper" n="4.5" title="Running a keeper" />
      <Pre>{`npm run keeper -- --url <devnet RPC URL> --keypair ~/.config/solana/keeper.json`}</Pre>
      <P>
        <C>--url devnet</C> is shorthand for the public devnet RPC, which is rate limited; a private RPC URL is steadier. Devnet&apos;s
        SOL and BTC feeds are sponsored and refreshed by Pyth, usually within a minute, so the keeper mostly just rebalances there.
      </P>
      <Table
        head={["Flag", "Default", "Meaning"]}
        minWidth={560}
        rows={[
          ["--interval", "5", "Seconds between passes"],
          ["--rebalance-bps", "10", "Rebalance when the band weight changed or the mark moved this many bps"],
          ["--batch", "6", "Rebalances per transaction, 1 to 10"],
          ["--markets", "all", "Comma list; WICK-DEMO is skipped unless named"],
          ["--once, --dry-run", "off", "One pass and exit; or log what would be sent"],
          ["--priority-fee", "0 on localnet, 20,000 elsewhere", "Micro-lamports per compute unit"],
        ]}
      />
      <P>Each pass does three things in order:</P>
      <UL>
        <li>
          Pushes a fresh Pyth price through Hermes for any feed older than half its market&apos;s maximum age. This step needs{" "}
          <C>HERMES_API_KEY</C>; on localnet it only logs a warning.
        </li>
        <li>
          Rebalances every open position that needs it, in batches. Each transaction holds up to <C>--batch</C>{" "}
          <C>rebalance_band</C> calls (six by default), with <C>sync_price</C> first on Pyth markets; a failing batch is retried one
          position at a time.
        </li>
        <li>Settles positions whose equity is zero at the current price, including ones a rebalance just emptied.</li>
      </UL>

      <Note tone="risk" label="lp risk">
        LPs lose when traders win, and the reserve can lock capital while open interest is high. Keeper outages widen the gap between the
        band&apos;s worst case and what a crash actually realises; equity never goes below zero, but it can reach it.
      </Note>
    </DocPage>
  );
}
