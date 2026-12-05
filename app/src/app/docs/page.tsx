import type { Metadata } from "next";
import { A, C, DocPage, H2, Ledger, Note, OL, P, UL } from "../../components/docs/prose";
import { CHAPTERS } from "../../components/docs/nav";

export const metadata: Metadata = { title: { absolute: "Overview · Wickless Manual" } };

const REPO = "https://github.com/bigmantech001/Wickless";
const PROGRAM_ID = "AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH";

export default function Page() {
  return (
    <DocPage
      href="/docs"
      sources={["README.md", "programs/wickless/src/math.rs", "app/src/lib/solana-server.ts", "Anchor.toml"]}
      lead={
        <>
          <strong>Wickless is a perpetual futures exchange on Solana where a price band you choose replaces the liquidation price.</strong>{" "}
          As price moves into the band your position shrinks along a straight line, and it grows back if price returns. A wick that would
          liquidate a standard perp costs part of your collateral instead of all of it, and you are still in the trade when price recovers.
        </>
      }
    >
      <H2 id="why" n="1.1" title="Why it exists" />
      <P>
        A standard perp has one hard line. Touch the liquidation price for a single print and the position is closed at a loss, even if
        price is back a minute later. Liquidation engines then sell into the move that triggered them, which is how a fast drop becomes a
        cascade. October 10, 2025 was the largest liquidation day on record, at about $19 billion across exchanges according to Coinglass.
      </P>
      <P>Wickless swaps that line for a range. Three ways to hold leverage through a wick, side by side:</P>
      <UL>
        <li>
          <strong>Standard perp</strong> - full size until the liquidation price, then nothing. The bounce happens without you.
        </li>
        <li>
          <strong>Stop-loss order</strong> - you pick the exit, but a wick fills it at the worst print and you are out for good.
        </li>
        <li>
          <strong>Wickless band</strong> - size fades across a range you choose and comes back if price returns. The program checks at open
          that the worst case through the whole band stays under 92% of your collateral.
        </li>
      </UL>

      <H2 id="where" n="1.2" title="Where everything lives" />
      <P>Every surface a reviewer or user can open, in one list.</P>
      <Ledger
        rows={[
          ["Landing page", <A key="l" href="/">/</A>],
          ["Trading terminal", <A key="a" href="/app">/app</A>],
          ["On-chain wick replay", <A key="r" href="/app?tab=replay">/app?tab=replay</A>],
          ["Liquidity pools", <A key="p" href="/app?tab=liquidity">/app?tab=liquidity</A>],
          ["Pick a market", "/app?market=BTC-PERP"],
          ["Wick Atlas (real crash data)", <A key="w" href="/atlas">/atlas</A>],
          ["Solana Blink page", <A key="b" href="/blink">/blink</A>],
          ["Actions manifest", <A key="m" href="/actions.json">/actions.json</A>],
          ["Action endpoint", "/api/actions/band"],
          ["Live protocol state (JSON)", <A key="o" href="/api/overview">/api/overview</A>],
          ["Source code (MIT)", <A key="g" href={REPO}>github.com/bigmantech001/Wickless</A>],
          ["Program id", PROGRAM_ID],
          ["Network today", "Localnet with a test oracle. Devnet deployment pending."],
        ]}
      />

      <H2 id="stack" n="1.3" title="The stack, in one paragraph" />
      <P>
        The on-chain program is Rust on <strong>Anchor 0.31.1</strong>: 13 instructions, 4 account types and 31 error codes, with every
        amount and price in 6-decimal fixed point (<C>MICRO_SCALE = 1_000_000</C>). Prices come from <strong>Pyth</strong> through the
        Pyth Solana Receiver, read by a small parser in <C>oracle.rs</C> that only accepts fully verified updates; a separate{" "}
        <C>manual-oracle</C> Cargo feature allows admin-set prices for local demos and is never built for mainnet. The app is{" "}
        <strong>Next.js 16.5</strong> with React 19 and Tailwind 4. Its server routes build transactions with the Anchor client and either
        sign them with a local demo key or return them unsigned for a Phantom or Solflare wallet. Charts use TradingView&apos;s
        lightweight-charts 5.3. Keys live in <C>.wickless-keys/</C> (gitignored) or in environment variables, and mainnet mode loads no
        keys at all. A TypeScript admin CLI and keeper bot in <C>scripts/</C> run markets outside the app.
      </P>

      <H2 id="reading" n="1.4" title="Reading order" />
      <OL>
        {CHAPTERS.slice(1).map((c) => (
          <li key={c.href}>
            <A href={c.href}>{c.title}</A> - {c.blurb.charAt(0).toLowerCase() + c.blurb.slice(1)}.
          </li>
        ))}
      </OL>

      <Note tone="risk" label="before you trade">
        Wickless has <strong>not been audited</strong>. It is a hackathon build that runs on a local validator with test USDC and an
        admin-set test oracle. Nothing here is an offer of a financial product, and leverage can lose your whole collateral.
      </Note>
    </DocPage>
  );
}
