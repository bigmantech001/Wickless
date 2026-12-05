import type { Metadata } from "next";
import { A, C, DocPage, H2, Ledger, Note, P, Pre, Table, UL } from "../../../components/docs/prose";

export const metadata: Metadata = { title: "Blink and HTTP API" };

export default function Page() {
  return (
    <DocPage
      href="/docs/api"
      sources={[
        "app/src/app/api/actions/band/route.ts",
        "app/src/app/actions.json/route.ts",
        "app/src/lib/actions.ts",
        "app/src/lib/api.ts",
        "app/src/app/api/*/route.ts",
      ]}
      lead={
        <>
          <strong>Wickless exposes a Solana Action, so a band position can be opened from a post on X or dial.to without visiting the
          app.</strong> Behind it, and behind the app, is a small set of HTTP routes that build transactions for you to sign and relay
          only the ones that touch Wickless.
        </>
      }
    >
      <H2 id="blink" n="6.1" title="The Blink" />
      <P>
        A Blink is a link that a wallet or a site like dial.to unfurls into buttons. The <A href="/blink">Blink page</A> previews the
        card, copies the link, and opens it in dial.to. The card always trades <C>SOL-PERP</C>, long only, and offers:
      </P>
      <UL>
        <li>
          <strong>Get 1,000 test USDC</strong>, when the server can mint test USDC. You pay the network fee; the server co-signs as
          mint authority.
        </li>
        <li>
          <strong>5x long, $100, band 2-4% below the mark</strong>, as a single button.
        </li>
        <li>
          <strong>Open long</strong> with your own collateral (1 to 5,000 USDC) and leverage (1x to 10x); the band comes from the same
          suggestion as the app.
        </li>
      </UL>
      <Table
        head={["Route", "Method", "Purpose"]}
        minWidth={560}
        rows={[
          ["/actions.json", "GET", "Maps /blink to /api/actions/band so clients can find the action"],
          ["/api/actions/band", "GET", "The card: title, icon, description with the live mark, buttons"],
          ["/api/actions/band?kind=open&lev=&amount=", "POST", "Body { account }; returns an unsigned open transaction"],
          ["/api/actions/band?kind=faucet", "POST", "Body { account }; returns a test-USDC mint transaction"],
          ["/api/actions/band/icon", "GET", "The 800 x 800 card image"],
        ]}
      />
      <P>Every action response carries the Solana Actions headers:</P>
      <Ledger
        rows={[
          ["Access-Control-Allow-Origin", "*"],
          ["X-Action-Version", "2.4"],
          ["X-Blockchain-Ids on devnet", "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1"],
          ["X-Blockchain-Ids on mainnet", "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp"],
          ["X-Blockchain-Ids on localnet", "not sent"],
        ]}
      />
      <Note tone="caveat" label="localnet">
        Blink clients such as dial.to run in the browser against public RPC, so they cannot reach a local validator. The Blink works end
        to end once the app runs on devnet with a public URL.
      </Note>

      <H2 id="routes" n="6.2" title="App routes" />
      <P>
        All under <C>app/src/app/api/</C>. Trade and LP routes take an optional <C>wallet</C>: without it, the server signs with the demo
        account if it has one.
      </P>
      <Table
        head={["Route", "Method", "Purpose"]}
        minWidth={680}
        rows={[
          ["/api/overview?wallet=", "GET", "Cluster, slot, feature flags, markets with pool stats, the wallet's positions and LP positions"],
          ["/api/open", "POST", "Open a band position: symbol, collateralUsdc, leverage, isLong, bandLow, bandHigh, slippageBps"],
          ["/api/close", "POST", "Close a position: symbol, positionId"],
          ["/api/lp", "POST", "Deposit or withdraw: action, symbol, amountUsdc or all, slippageBps"],
          ["/api/submit", "POST", "Relay a wallet-signed transaction (base64)"],
          ["/api/faucet", "POST", "Mint test USDC (default 5,000, max 50,000); airdrops 2 SOL below 1 SOL"],
          ["/api/shock", "POST", "Test-oracle markets: set a new price, then rebalance and settle every position"],
          ["/api/replay", "POST", "Run a replay preset: flash_wick, black_swan or short_squeeze"],
          ["/api/candles", "GET", "Binance reference candles: symbol, interval 1m to 1d, 300 per call"],
        ]}
      />

      <H2 id="shape" n="6.3" title="Request and response shape" />
      <Pre label="POST /api/open">{`{
  "symbol": "SOL-PERP",
  "collateralUsdc": 500,
  "leverage": 5,
  "isLong": true,
  "bandLow": 55.8,
  "bandHigh": 62.17,
  "slippageBps": 50,
  "wallet": "<your public key>"
}`}</Pre>
      <Pre label="response">{`{ "ok": true, "mode": "wallet", "computeUnits": <simulated units>, "transaction": "<base64, unsigned>" }

{ "ok": false, "error": "Band worst-case crash loss exceeds 92% collateral buffer — tighten band or reduce leverage" }`}</Pre>
      <P>
        With the demo account, <C>mode</C> is <C>demo</C> and the response carries a <C>signature</C> instead of a transaction. Program
        errors come back with the message from the error table in the <A href="/docs/program">program reference</A>.
      </P>

      <H2 id="limits" n="6.4" title="Input and relay limits" />
      <UL>
        <li>Symbols must match <C>^[A-Z0-9-]{"{1,16}"}$</C>; wallets must be on-curve public keys (program addresses are rejected).</li>
        <li>Collateral up to 1,000,000 USDC per open, LP amounts up to 10,000,000, slippage 1 to 500 bps (default 50).</li>
        <li>
          <C>/api/submit</C> accepts at most 4,000 base64 characters, verifies every signature, and refuses any instruction outside
          Wickless, the associated-token program and the compute-budget program.
        </li>
      </UL>
      <Note tone="risk" label="demo routes">
        <C>/api/faucet</C>, <C>/api/shock</C> and <C>/api/replay</C> have no authentication of their own: they work whenever the server
        holds the admin and demo keys. On mainnet the server loads no keys, so all three are off.
      </Note>
    </DocPage>
  );
}
