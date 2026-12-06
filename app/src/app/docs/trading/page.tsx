import type { Metadata } from "next";
import { A, C, DocPage, H2, Note, P, Pre, Stages, Table } from "../../../components/docs/prose";
import { MARKET_SPECS, type Cluster } from "../../../lib/market-specs";

export const metadata: Metadata = { title: "Trading with a band" };

const CLUSTER_LABEL: Record<Cluster, string> = { localnet: "Localnet", devnet: "Devnet", "mainnet-beta": "Mainnet" };
const usd = (n: number) => (n ? `$${n.toLocaleString("en-US")}` : "none");
const pct = (bps: number) => `${(bps / 100).toFixed(2).replace(/\.?0+$/, "")}%`;

export default function Page() {
  const rows = (Object.keys(MARKET_SPECS) as Cluster[]).flatMap((c) =>
    MARKET_SPECS[c].map((m) => [
      `${CLUSTER_LABEL[c]} · ${m.symbol}`,
      m.oracle === "pyth" ? "Pyth" : "Test oracle",
      `${m.maxLeverage}x`,
      pct(m.takerFeeBps),
      pct(m.rebalanceFeeBps),
      pct(m.minLpReserveBps),
      usd(m.maxPositionUsd),
    ])
  );

  return (
    <DocPage
      href="/docs/trading"
      sources={[
        "app/src/components/TradeView.tsx",
        "app/src/lib/band-math.ts",
        "app/src/app/api/open/route.ts",
        "app/src/lib/market-specs.ts",
      ]}
      lead={
        <>
          <strong>You choose a side, collateral and leverage; the app suggests a band and shows the worst case before you sign.</strong>{" "}
          The order goes on chain with a price limit, and from then on the position resizes itself as keepers rebalance it. You close it
          whenever you like, inside the band, past it or above it.
        </>
      }
    >
      <H2 id="open" n="3.1" title="Opening a position" />
      <P>
        The order form on the <A href="/app">Trade tab</A> has five inputs. Changing side resets the band to the suggestion. Changing
        leverage moves the band only while it is still on the suggestion; a band you edited stays where you put it.
      </P>
      <P>
        The landing page has a shorter path: pick a market, a side and 3x, 5x or 10x, and <C>POST /api/try</C> opens a $100 position
        from the shared demo account with the suggested band. It needs no wallet and is limited to one open per visitor every 20
        seconds.
      </P>
      <Table
        head={["Control", "What it does", "Default"]}
        minWidth={620}
        rows={[
          ["Side", "Long or short", "Long"],
          ["Collateral", "USDC you put in; your balance is shown beside it", "$500 ($100 on mainnet)"],
          ["Leverage", "1x up to the market's maximum", "5x, or the market max if lower"],
          ["Protection band", "Low and high edge; editable, or left on the suggestion", "Suggested for the leverage"],
          ["Max slippage", "How far the mark may move before the open fails", "0.5% (0.1% and 1% offered)"],
        ]}
      />
      <P>
        The suggestion comes from <C>computeSmartBand</C>. It places the band closer to entry as leverage rises, so higher leverage gets a
        tighter range:
      </P>
      <Pre label="band-math.ts">{`m        = min(0.45, 0.78 / leverage)
long     band = [ P x (1 - 1.15m) , P x (1 - 0.55m) ]
short    band = [ P x (1 + 0.55m) , P x (1 + 1.15m) ]

5x long  ->  about -17.9% to -8.6% from entry`}</Pre>

      <H2 id="preview" n="3.2" title="Reading the preview" />
      <P>Below the inputs the form prices the order before anything is signed:</P>
      <Table
        head={["Line", "Meaning"]}
        minWidth={520}
        rows={[
          ["Worst case through the band", "Dollar loss and share of collateral if price runs straight through, against the 92% the program allows"],
          ["Size, Notional", "Full size in the base asset, and in USD at the current price"],
          ["Entry", "The current mark; the fill uses the on-chain mark at execution"],
          ["Taker fee", "Charged on open and again on close"],
          ["Standard perp liquidation", "Where the same trade would be liquidated on a standard perp with a 5% maintenance margin"],
        ]}
      />
      <P>
        The exposure profile panel draws the same order: the amber line is your size at each price, the dashed red line is the standard
        perp that drops to zero at its liquidation price.
      </P>

      <H2 id="sent" n="3.3" title="What actually gets sent" />
      <Stages
        items={[
          {
            title: "Build",
            body: (
              <>
                <C>POST /api/open</C> creates your USDC account if needed, prepends <C>sync_price</C> on Pyth markets and adds{" "}
                <C>open_band_position</C> with a price limit of the mark plus or minus your slippage.
              </>
            ),
          },
          { title: "Simulate", body: "The server simulates it and sets the compute limit to the measured units plus 20%." },
          {
            title: "Sign",
            body: "With the demo account the server signs and sends. With your wallet it returns the transaction unsigned and your wallet signs it.",
          },
          {
            title: "Relay",
            body: (
              <>
                <C>POST /api/submit</C> only forwards transactions whose every instruction targets Wickless, the associated-token program
                or the compute-budget program.
              </>
            ),
          },
        ]}
      />

      <H2 id="close" n="3.4" title="Watching and closing" />
      <P>
        The positions panel lists open positions with their current exposure, and a History view with closed ones. Selecting a position
        redraws the exposure profile and the chart levels for it. <C>close_position</C> settles at the current mark, charges the taker fee
        on the active size (never more than the remaining equity) and pays out. A winner&apos;s payout is capped at their own collateral
        plus the LP pool&apos;s realised collateral, so one trader&apos;s profit is never paid from another trader&apos;s deposit.
      </P>
      <P>
        After a close the app opens a share sheet with the trade&apos;s PnL card. The same card is served at{" "}
        <C>/api/card/&lt;position address&gt;</C> and has a public page at <C>/t/&lt;position address&gt;</C>, both read from the
        position account on chain. <C>/app?position=&lt;address&gt;</C> opens the Trade tab with that position selected.
      </P>

      <H2 id="markets" n="3.5" title="Markets and fees" />
      <P>
        Every market&apos;s parameters live in one file, <C>app/src/lib/market-specs.ts</C>, shared by the app server and the admin CLI.
        This table is rendered from it.
      </P>
      <Table
        head={["Market", "Oracle", "Max lev.", "Taker", "Rebalance", "LP reserve", "Position cap"]}
        minWidth={720}
        rows={rows}
      />
      <Note tone="caveat" label="devnet">
        Devnet runs SOL-PERP and BTC-PERP, each seeded with $100,000 of test USDC. JUP-PERP is in the devnet spec but has not been
        created: its sponsored Pyth feed on devnet goes minutes stale, and pushing fresh updates needs a Hermes API key.
      </Note>

      <H2 id="oracle" n="3.6" title="The test oracle" />
      <P>
        On localnet the markets use an admin-set price, so you can stage a wick on purpose. The Test oracle panel offers -10%, -5%, +5%
        and +10% buttons or a typed price. Applying it calls <C>POST /api/shock</C>, which sets the new price on chain and then runs a
        keeper pass in the server: every open position whose last mark differs is rebalanced, and any position left with zero equity is
        settled. The panel only appears on test-oracle markets when the server holds the admin key. On devnet the listed markets
        follow Pyth, so the panel does not appear and <C>/api/shock</C> answers 409 for them. The only test-oracle market there is the
        replay&apos;s <C>WICK-DEMO</C>.
      </P>

      <Note tone="caveat" label="the chart">
        The candles on the Trade tab are Binance spot candles (USDT pairs), fetched through <C>/api/candles</C> and shown for reference. On test-oracle markets the
        entry, band and liquidation levels are not drawn on them, because the market settles at the admin-set price, not at Binance&apos;s.
      </Note>
    </DocPage>
  );
}
