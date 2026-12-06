import type { Metadata } from "next";
import { A, C, DocPage, Figures, H2, H3, Note, P, Table, UL } from "../../../components/docs/prose";

export const metadata: Metadata = { title: "Evidence: Atlas and replay" };

const EVENTS: [string, string, string][] = [
  ["2026-12-04", "Crash", "-24.39%"],
  ["2026-01-31", "Crash", "-18.03%"],
  ["2025-10-10", "Crash", "-23.60%"],
  ["2025-03-03", "Crash", "-22.11%"],
  ["2025-03-02", "Squeeze", "+25.19%"],
  ["2024-08-05", "Crash", "-20.47%"],
  ["2024-04-13", "Crash", "-24.26%"],
  ["2024-03-19", "Crash", "-15.27%"],
  ["2024-03-05", "Crash", "-21.21%"],
  ["2024-01-03", "Crash", "-20.35%"],
  ["2023-11-10", "Squeeze", "+27.02%"],
  ["2023-07-14", "Squeeze", "+23.53%"],
  ["2023-06-10", "Crash", "-26.44%"],
  ["2023-01-14", "Squeeze", "+35.32%"],
];

export default function Page() {
  return (
    <DocPage
      href="/docs/evidence"
      sources={[
        "app/src/lib/solana-server.ts",
        "app/src/lib/atlas.ts",
        "app/scripts/fetch-atlas.mjs",
        "app/public/atlas/sol.json",
        "tests/wickless.ts",
      ]}
      lead={
        <>
          <strong>Two kinds of evidence back the claim: the program run on chain against scripted wicks, and a model run on real SOL
          crash data.</strong> The first proves the instructions do what the docs say. The second shows how band settings would have
          fared on the market&apos;s worst days, including the settings that do badly.
        </>
      }
    >
      <H2 id="replay" n="5.1" title="The on-chain replay" />
      <P>
        The <A href="/app?tab=replay">replay tab</A> calls <C>POST /api/replay</C>. The server opens a fresh Wickless position on an
        isolated test market, <C>WICK-DEMO</C>, then walks a scripted price path: each step is one
        transaction that sets the oracle price and rebalances the position together, so replays run by different visitors at the
        same time cannot affect each other. The last transaction closes the position. Every preset puts up $200 of collateral at 5x from a $200
        entry: a full size of 5 SOL.
      </P>
      <P>
        The replay runs wherever the program was built with <C>manual-oracle</C> and the server holds the admin and demo keys. That
        is localnet and the devnet deployment; a mainnet build has neither.
      </P>
      <Table
        label="measured on chain"
        head={["Preset", "Band", "Path", "Wickless", "Standard perp", "Txs"]}
        minWidth={760}
        rows={[
          ["Flash wick, long", "$164-180", "200 → 166 → 196", "$150.79", "$0, liquidated at $170", "16"],
          ["Black swan, long", "$164-180", "200 → 148", "$36.99", "$0, liquidated at $170", "12"],
          ["Short squeeze, short", "$216-232", "200 → 228 → 190", "$214.04", "$250.00, never hit $230", "14"],
        ]}
      />
      <P>
        The squeeze row is the honest one to read twice. The standard short survived because price peaked $2 short of its liquidation
        price, and it finished $35.96 ahead of the Wickless short, whose band had already cut size on the way up. Wickless gives up some upside in exchange for not
        being wiped out.
      </P>
      <Note tone="caveat" label="what is on chain">
        Only the Wickless position is on chain. The standard perp beside it is computed in JavaScript with a 5% maintenance margin, from
        the same path.
      </Note>

      <H2 id="atlas" n="5.2" title="The Wick Atlas" />
      <P>
        The <A href="/atlas">Wick Atlas</A> replays SOL&apos;s largest one-day moves since January 2023 on real one-minute candles.{" "}
        <C>app/scripts/fetch-atlas.mjs</C> ranks every completed day by open-to-low (crashes) and open-to-high (squeezes), keeps the top
        ten crashes and top four squeezes that are at least ten days apart, and saves 360 minutes either side of each extreme: 14 windows
        of 721 candles, snapshotted on December 5, 2026 into <C>public/atlas/sol.json</C>.
      </P>
      <P>
        Each window opens a standard perp and a Wickless position at the first candle and closes both at the last, longs on crash days and
        shorts on squeeze days, with $1,000 collateral, a 0.10% taker fee and a 0.15% rebalance fee. Inside each candle the model walks
        open, high, low, close (or open, low, high, close for a green candle) and rebalances every 0.5% of movement, booking each
        step&apos;s loss at that step&apos;s price.
      </P>
      <H3>Results by preset</H3>
      <Table
        head={["Preset", "Std. liquidated", "Wickless ahead", "Kept, standard", "Kept, Wickless", "Wickless at $0"]}
        minWidth={720}
        rows={[
          ["Tight band, 5x, 2-4%", "11 / 14", "11 / 14", "16.5%", "63.9%", "0"],
          ["Deep band, 5x, 10-18%", "11 / 14", "4 / 14", "16.5%", "24.2%", "7"],
          ["Low leverage, 3x, 15-30%", "0 / 14", "0 / 14", "66.4%", "61.5%", "0"],
        ]}
      />
      <Figures
        items={[
          { value: "$542.82", label: "Wickless, Oct 10 2025, tight band, of $1,000", tone: "band" },
          { value: "$0", label: "Standard 5x long, same day", tone: "down" },
          { value: "517", label: "Rebalances that day" },
          { value: "$182.08", label: "Fees paid that day" },
        ]}
      />
      <P>
        Read the table both ways. A tight band near entry at 5x keeps most of the collateral on days that liquidate a standard perp. A deep
        band at the same leverage does worse than a standard perp on most of these days: with $1,000 at 5x, the region between entry and
        a band 10% away is still at full size, and twenty-percent crashes run through the whole band. At 3x with a wide band, neither
        side is liquidated, and the band&apos;s fees make Wickless slightly worse.
      </P>
      <H3>The fourteen windows</H3>
      <Table head={["Day (UTC)", "Kind", "Day move"]} minWidth={360} rows={EVENTS} />

      <H2 id="limits" n="5.3" title="What the Atlas does not model" />
      <UL>
        <li>Funding, slippage, and keeper outages.</li>
        <li>Exchange data, not the oracle: candles are Binance SOL/USDT, not Pyth prices.</li>
        <li>
          <strong>The program&apos;s re-lever cap.</strong> The model sizes every step as w(P) times full size. The program also caps
          full size by what current equity can protect and by maximum leverage on that equity, which would stop a deep band from
          re-levering after losses. The model is therefore harsher on deep bands than the program would be.
        </li>
      </UL>

      <H2 id="tests" n="5.4" title="Tests" />
      <P>
        <strong>13 Rust unit tests</strong> (<C>npm run test:rust</C>) cover the band weight, solvency, the re-lever cap, LP pricing and
        reserve math, and the Pyth parser against real mainnet SOL/USD account bytes.{" "}
        <strong>8 integration tests</strong> (<C>npm run test:anchor</C>) run against a manual-oracle validator: admin-only market
        creation, rejected unsafe bands, a -17% wick that the position survives, a +14% squeeze, LP pricing with open profit, the open
        interest cap and payout cap, reserve-blocked withdrawals, pause semantics and Pyth oracle checks. The integration tests check the
        vault invariant after their trades: vault balance equals LP collateral plus open collateral. None of these run against devnet;
        the devnet deployment is exercised by hand through the app and the replay.
      </P>
    </DocPage>
  );
}
