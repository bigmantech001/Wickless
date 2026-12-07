import type { Metadata } from "next";
import { A, C, DocPage, Figures, H2, Note, P, Pre, Stages, Table, UL } from "../../../components/docs/prose";

export const metadata: Metadata = { title: "How a band works" };

// The flash-wick replay preset (solana-server.ts REPLAY_PRESETS.flash_wick): 5x long, $200 collateral, entry $200, band $164-180.
const LOW = 164;
const HIGH = 180;
const PATH = [200, 180, 175, 170, 166, 172, 180, 196];
const weight = (p: number) => Math.max(0, Math.min(1, (p - LOW) / (HIGH - LOW)));

export default function Page() {
  return (
    <DocPage
      href="/docs/mechanism"
      sources={[
        "programs/wickless/src/math.rs",
        "programs/wickless/src/instructions/open_band_position.rs",
        "programs/wickless/src/instructions/rebalance_band.rs",
        "app/src/lib/solana-server.ts",
      ]}
      lead={
        <>
          <strong>Every position carries a band, and its size is a straight line across that band.</strong> Above the band a long is at
          full size, below it the long is flat, and in between it holds a share proportional to how far price sits inside. Anyone can call
          the instruction that moves a position onto that line, so the size follows price without a liquidator.
        </>
      }
    >
      <H2 id="curve" n="2.1" title="The exposure curve" />
      <P>
        The program stores <C>band_low</C> and <C>band_high</C> on each position and computes a weight in basis points (0 to 10,000) in{" "}
        <C>compute_band_weight_bps</C>. A long sits below its entry, a short above it.
      </P>
      <Pre label="math.rs">{`long:   w(P) = 1                                when P >= band_high
        w(P) = (P - band_low) / (band_high - band_low)    inside the band
        w(P) = 0                                when P <= band_low

short:  w(P) = 1                                when P <= band_low
        w(P) = (band_high - P) / (band_high - band_low)   inside the band
        w(P) = 0                                when P >= band_high

active size = w(P) x full size`}</Pre>
      <P>
        Full size is the size you opened with, capped by what your current equity can still protect and by the market&apos;s maximum
        leverage on that equity. That second cap matters after a loss: a position that has bled equity is <strong>never re-levered past
        its band&apos;s protection</strong>, which a Rust test (<C>test_losing_position_is_not_relevered_past_its_band</C>) pins down.
      </P>

      <H2 id="valid" n="2.2" title="What makes a band valid" />
      <P>
        <C>open_band_position</C> rejects a band unless three rules hold. They are checked on chain, and the app runs the same checks
        before you sign (<C>validateBandPreview</C> in <C>band-math.ts</C>).
      </P>
      <UL>
        <li>
          <strong>Width</strong>: at least 0.5% of the entry price (<C>MIN_BAND_WIDTH_BPS = 50</C>), otherwise <C>BandTooNarrow</C>.
        </li>
        <li>
          <strong>Leverage</strong>: full notional must not exceed collateral times the market&apos;s maximum leverage.
        </li>
        <li>
          <strong>Worst case</strong>: the loss from running price continuously from entry through the whole band, plus a fee budget of
          one rebalance fee and two taker fees, must be at most 92% of collateral (<C>MAX_BAND_RISK_BPS = 9_200</C>), otherwise{" "}
          <C>BandSolvencyExceeded</C>.
        </li>
      </UL>
      <P>Worked through for the replay&apos;s flash-wick preset, a 5x long of 5 SOL at $200 with a $164 to $180 band:</P>
      <Pre label="worst case">{`price loss  = 5 x ((200 - 180) + (180 - 164) / 2)  = 5 x 28    = $140.00
fee budget  = 5 x 180 x (15 + 2 x 5) / 10,000              = $  2.25
total       = $142.25  =  71.1% of $200 collateral   <= 92%   valid`}</Pre>

      <H2 id="keepers" n="2.3" title="Keepers move size onto the line" />
      <P>
        Size only changes when someone calls <C>rebalance_band</C>. It needs no permission: any signer can send it, and the keeper bot
        in <C>scripts/keeper.ts</C> does so every 5 seconds by default. One call:
      </P>
      <Stages
        items={[
          { title: "Settle", body: "Books profit or loss on the current size since the last mark. Equity never goes below zero." },
          { title: "Resize", body: "Computes w(P) at the new mark and sets the active size to w(P) times full size." },
          { title: "Charge", body: "Takes the rebalance fee on the size that changed, into the market's vault." },
          { title: "Record", body: "Updates the market's long and short totals so the LP pool is marked to the oracle in one step." },
        ]}
      />
      <P>
        If the mark has not moved since the last rebalance the call fails with <C>RebalanceNotNeeded</C>. When a position that dipped
        below 80% weight returns to full size, the market&apos;s <C>wick_saves_count</C> goes up by one.
      </P>

      <H2 id="past" n="2.4" title="Past the far edge" />
      <P>
        Below a long&apos;s <C>band_low</C> the weight is zero and the position is flat. What is left of the equity stays inside the
        position as USDC: there is no liquidator, no penalty, and the owner can close it whenever they like. If equity reaches exactly
        zero, for example because price gapped between two rebalances, anyone can call <C>settle_empty_position</C> to close it with a
        zero payout so its collateral returns to the LP pool.
      </P>

      <H2 id="life" n="2.5" title="The life of one position" />
      <P>
        The replay&apos;s flash-wick run, step by step. Each step after the open is one transaction on chain that sets the
        oracle price and calls <C>rebalance_band</C> together, 9 transactions in all with the open and the close.
      </P>
      <Table
        label="flash wick · 5x long · band $164-180"
        head={["Step", "Price", "Exposure", "Standard 5x perp"]}
        minWidth={520}
        rows={PATH.map((p, i) => [
          i === 0 ? "open" : String(i).padStart(2, "0"),
          `$${p}`,
          `${Math.round(weight(p) * 1000) / 10}%`,
          i < 3 ? "open, full size" : i === 3 ? "liquidated at $170" : "gone",
        ])}
      />
      <P>The position is closed at $196, after step 07.</P>
      <Figures
        items={[
          { value: "$150.79", label: "Wickless payout of $200 collateral", tone: "band" },
          { value: "$0", label: "Standard perp, liquidated at $170", tone: "down" },
          { value: "$2.28", label: "Rebalance fees across the run" },
          { value: "16", label: "Transactions on chain" },
        ]}
      />
      <P>
        You can run this yourself on the <A href="/app?tab=replay">replay tab</A>. The standard perp beside it is computed by the server
        in JavaScript with a 5% maintenance margin; only the Wickless position is on chain.
      </P>

      <H2 id="glance" n="2.6" title="The app at a glance" />
      <Table
        head={["Area", "What it holds"]}
        minWidth={480}
        rows={[
          ["Trade", "Market bar, reference chart, exposure profile, your positions, the order form and, on localnet's test-oracle markets, the oracle panel"],
          ["Quick trade", "The landing page opens a $100 band position from the demo account in one click, at 3x, 5x or 10x"],
          ["Share card", "After a close the app offers a PnL card; /t/<address> is its public page, drawn from the position account"],
          ["Liquidity", "Each market's pool: value, share price, reserve, what you can withdraw, and your LP positions"],
          ["Wick replay", "Three scripted price paths run on chain against a fresh position, beside a standard perp"],
          ["Wick Atlas", "SOL's largest crash and squeeze days since 2023, replayed minute by minute"],
          ["Blink", "A Solana Action that opens a band position from a post on X or dial.to"],
        ]}
      />

      <Note tone="caveat" label="discrete steps">
        The curve is continuous, rebalances are not. Each keeper step books the loss at that step&apos;s price, so a fast crash through the
        band realises more than the continuous worst case. The replay&apos;s black-swan preset loses 81.5% where the formula above gives
        about 70%.
      </Note>
    </DocPage>
  );
}
