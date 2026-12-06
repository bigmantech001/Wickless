import type { Metadata } from "next";
import { A, C, DocPage, H2, H3, Note, P, Table, UL } from "../../../components/docs/prose";

export const metadata: Metadata = { title: "Limits and FAQ" };

const FAQ: [string, React.ReactNode][] = [
  [
    "Is it live?",
    <>
      On devnet, not on mainnet. It has run on Solana devnet since December 6, 2026 with test USDC: SOL-PERP and BTC-PERP on Pyth
      prices, plus the replay&apos;s test-oracle market. The code has a guarded mainnet path (Pyth prices, wallet-only mode, capped
      markets), but it has not been audited and has not been deployed to mainnet. The app is not publicly hosted yet.
    </>,
  ],
  [
    "Can I still lose everything?",
    <>
      Yes. The program guarantees the continuous worst case through the band is at most 92% of collateral at open, but a crash that
      outruns the keepers can realise more, up to the whole collateral. Equity never goes below zero.
    </>,
  ],
  [
    "Who pays the keepers?",
    <>
      Nobody. <C>rebalance_band</C> is permissionless and pays no reward; the keeper bot in this repo pays only the network fee. Rebalance
      fees go to LPs, not to the keeper.
    </>,
  ],
  [
    "What does a band cost compared with a standard perp?",
    <>
      A rebalance fee on every resize: 0.10% to 0.20% of the size that changed, depending on the market (0.15% on SOL-PERP and in the
      replay). In the replay&apos;s flash wick that came to
      $2.28 on $1,000 of notional, and it is the reason a wide band at low leverage ends slightly behind a standard perp on days that
      liquidate neither.
    </>,
  ],
  [
    "Why does the Atlas show some bands losing to a standard perp?",
    <>
      Because they do. A band far from entry at 5x leaves a large region at full size before it starts cutting, and twenty-percent days
      run through it. The Atlas shows every preset, not only the one that wins. See <A href="/docs/evidence">Evidence</A>.
    </>,
  ],
  [
    "Is there a funding rate?",
    <>Not yet. Without one, a market with lopsided open interest has no mechanism pulling it back toward balance.</>,
  ],
];

export default function Page() {
  return (
    <DocPage
      href="/docs/limits"
      sources={[
        "README.md",
        "app/src/lib/solana-server.ts",
        "app/src/lib/atlas.ts",
        "app/src/app/api/candles/route.ts",
        "app/src/app/api/try/route.ts",
      ]}
      lead={
        <>
          <strong>This chapter labels every part of Wickless that is simulated, cached, or only a demo, so the parts that are real can be
          trusted.</strong> It also lists what is missing and answers the questions a careful reviewer asks first.
        </>
      }
    >
      <H2 id="real" n="9.1" title="Real or demo" />
      <Table
        head={["Thing", "Status", "Detail"]}
        minWidth={700}
        rows={[
          ["Program and its checks", "Real", "Deployed on Solana devnet and on a local validator; every number in the replay comes from it"],
          ["USDC", "Test token", "A 6-decimal test mint (on devnet 2WmEDaY9…9PY1); the faucet mints it"],
          ["Prices on localnet", "Test oracle", "Admin-set through update_oracle_price; anyone using the demo server can move them"],
          ["WICK-DEMO on devnet", "Test oracle", "The replay's own market; the devnet build includes manual-oracle so the replay can set its price"],
          [
            "Prices on devnet and mainnet",
            "Pyth",
            "Sponsored Pyth push feeds read through the Pyth Solana Receiver, fully verified updates only. Devnet: SOL and BTC; JUP-PERP not created",
          ],
          ["Landing quick trade", "Real, demo account", "A $100 on-chain position opened by the shared demo account; rate limited"],
          ["PnL cards and /t/ pages", "Real", "Drawn from the position account on chain at request time"],
          ["Hosting", "Not yet", "The app is not publicly hosted yet"],
          ["Demo account", "Server key", "The server signs for a shared demo trader; your wallet replaces it when connected"],
          ["Trade-tab chart", "Reference", "Binance spot candles, cached 15 seconds; levels drawn only on Pyth markets"],
          ["Wick replay", "Half on chain", "Wickless position on chain; standard perp computed in JavaScript"],
          ["Wick Atlas", "Model on real data", "Binance one-minute candles snapshotted Dec 5 2026; run in the browser"],
          ["Landing hero animation", "Simulation", "Synthetic candles, labelled as a simulation on the page"],
          ["Pyth on localnet", "Fixed fixture", "A SOL/USD account written at validator start; nothing updates it"],
        ]}
      />

      <H2 id="keys" n="9.2" title="Keys and data" />
      <UL>
        <li>
          On localnet and devnet the server can hold two keys: the admin (also the test USDC mint authority) and the demo trader. They live
          in <C>.wickless-keys/</C> or in environment variables, never in the repository. On devnet the admin key is{" "}
          <C>9Wsvi…aRbe</C>, also the program&apos;s upgrade authority.
        </li>
        <li>On mainnet the server loads no keys at all. Every transaction is signed in your wallet.</li>
        <li>
          The app keeps no account or profile. The only browser storage is the mainnet risk acknowledgement (
          <C>wickless.risk-ack.v1</C> in localStorage). The quick-trade route holds visitors&apos; IP addresses in server memory, for
          its rate limit only.
        </li>
        <li>
          Share cards and <C>/t/&lt;address&gt;</C> pages are public: anyone with a position&apos;s address can see its figures, as
          they could on an explorer.
        </li>
      </UL>

      <H2 id="known" n="9.3" title="Known limitations" />
      <UL>
        <li><strong>Not audited.</strong></li>
        <li><strong>No funding rate.</strong></li>
        <li>
          <strong>Keeper dependence.</strong> Between rebalances a position keeps its old size; a gap can exceed the band&apos;s worst
          case.
        </li>
        <li>
          <strong>Oracle latency.</strong> Trades fill at a Pyth price up to the market&apos;s maximum age old (120 seconds on devnet, 60 on the
          mainnet specs).
        </li>
        <li>
          <strong>Discrete steps.</strong> The black-swan replay loses 81.5% where the continuous formula gives about 70%.
        </li>
        <li>
          <strong>LP risk.</strong> LPs lose when traders win, and the reserve can lock their capital.
        </li>
        <li>
          <strong>Keeper&apos;s Pyth push untested live.</strong> Reading Pyth works on devnet: SOL-PERP and BTC-PERP sync from
          sponsored feeds. The keeper&apos;s own Hermes push is verified only against the Pyth packages and localnet fixtures, because
          public Hermes needs an API key. That is also why JUP-PERP, whose devnet feed goes minutes stale, is not created.
        </li>
        <li>
          <strong>Devnet only, single key.</strong> One key is the upgrade authority, the protocol admin and the test-USDC mint
          authority.
        </li>
        <li>
          <strong>Admin-set prices exist on devnet.</strong> The devnet build includes <C>manual-oracle</C> for the replay; the SOL and
          BTC markets are Pyth and cannot be set by hand, but the build is not the one mainnet would run.
        </li>
        <li>
          <strong>Not hosted.</strong> There is no public URL yet, so the Blink and share links only unfurl once it is deployed.
        </li>
        <li>
          <strong>Atlas model gap.</strong> It does not apply the program&apos;s re-lever cap, which makes it harsher on deep bands than
          the program.
        </li>
      </UL>

      <H2 id="faq" n="9.4" title="FAQ" />
      {FAQ.map(([q, a]) => (
        <div key={q}>
          <H3>{q}</H3>
          <P className="mt-3">{a}</P>
        </div>
      ))}

      <Note tone="risk" label="disclaimer">
        Unaudited software for demonstration, on devnet with test tokens. Not an offer of any financial product. Leverage can lose your
        whole collateral.
      </Note>
    </DocPage>
  );
}
