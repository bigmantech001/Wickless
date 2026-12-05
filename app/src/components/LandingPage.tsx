import Link from "next/link";
import { clsx } from "clsx";
import { Wordmark } from "./ui";
import { ExposureDiagram, ExposureLegend } from "./landing/ExposureDiagram";
import { LiveStrip } from "./landing/LiveStrip";

const CONTAINER = "mx-auto max-w-[1120px] px-6";

function LinkButton({
  href,
  variant = "secondary",
  size = "lg",
  children,
}: {
  href: string;
  variant?: "primary" | "secondary";
  size?: "md" | "lg";
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={clsx(
        "inline-flex items-center justify-center rounded-sm font-medium transition-colors",
        size === "md" ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-[14px]",
        variant === "primary"
          ? "bg-fg text-canvas hover:bg-white"
          : "border border-line-strong bg-raised text-fg hover:border-fg-3"
      )}
    >
      {children}
    </Link>
  );
}

function Section({
  id,
  eyebrow,
  title,
  intro,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-14 border-t border-line">
      <div className={clsx(CONTAINER, "grid gap-10 py-20 lg:grid-cols-[300px_1fr] lg:gap-16")}>
        <div>
          <p className="text-[13px] text-fg-3">{eyebrow}</p>
          <h2 id={`${id}-title`} className="mt-2 text-[26px] font-medium leading-tight tracking-[-0.015em] text-fg">
            {title}
          </h2>
          {intro && <p className="mt-4 text-[15px] leading-relaxed text-fg-2">{intro}</p>}
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  );
}

const STEPS = [
  {
    title: "Choose a band",
    body: (
      <>
        A long’s band sits below entry, a short’s above. The program rejects bands narrower than 0.5% and bands where
        running through the whole band, fees included, would cost more than 92% of your collateral.
      </>
    ),
  },
  {
    title: "Keepers follow the price",
    body: (
      <>
        Your size is a weight <span className="font-mono text-[13px] text-fg">w(P)</span> of full size: 100% on the safe
        side of the band, 0% past its far edge, linear in between. As the oracle moves (Pyth on mainnet), keepers
        rebalance the position to that weight for a small fee on the size changed.
      </>
    ),
  },
  {
    title: "Recover, or close",
    body: (
      <>
        If price comes back, the same schedule adds the size back. You can close at the oracle price at any time and
        receive your equity less the taker fee. Closing is never paused.
      </>
    ),
  },
];

const COMPARISON: { label: string; standard: string; wickless: string }[] = [
  {
    label: "At the old liquidation price",
    standard: "The position is closed and the remaining margin goes to the liquidation penalty.",
    wickless: "There is no liquidation price. Size is already partly reduced and keeps shrinking as price goes deeper.",
  },
  {
    label: "A wick that recovers",
    standard: "Liquidated at the low. You are out of the market for the recovery.",
    wickless:
      "Sheds size on the way down and adds it back on the way up. The cost is the loss taken at reduced size plus rebalance fees.",
  },
  {
    label: "A sustained move through the band",
    standard: "Liquidated, plus the penalty.",
    wickless:
      "Ends at zero exposure past the band’s far edge, with the remaining equity held in USDC. The loss is set by the band you chose.",
  },
  {
    label: "What you pay",
    standard: "Trading fees, funding, and the liquidation penalty if it comes to that.",
    wickless: "A taker fee on open and close and a rebalance fee per keeper step. There is no funding rate yet.",
  },
  {
    label: "Most you can lose",
    standard: "Your collateral.",
    wickless: "Your collateral. Equity floors at zero; you never owe more than you posted.",
  },
  {
    label: "Counterparty",
    standard: "Varies: an order book or a pool.",
    wickless: "The market’s liquidity pool.",
  },
];

const LP_FACTS = [
  {
    title: "Counterparty to every position",
    body: "Each market has one pool. When traders lose, the pool gains; when traders win, the pool pays.",
  },
  {
    title: "Earns the fees",
    body: "Taker fees on every open and close and the rebalance fee on every keeper step accrue to the pool.",
  },
  {
    title: "Withdrawals respect a reserve",
    body: "A share of the larger side’s full-size open interest must stay in the pool, so capital can’t leave positions uncovered.",
  },
  {
    title: "Share price marks open PnL",
    body: "Deposits and withdrawals are priced at pool value including positions’ unrealised PnL, so nobody enters or exits ahead of it.",
  },
];

const RISKS = [
  {
    title: "Unaudited software",
    body: "The program has not had an external audit. Markets launch guarded, with on-chain caps on position size, open interest and LP capital.",
  },
  {
    title: "No funding rate",
    body: "One-sided open interest is priced only by fees. The pool carries any imbalance between longs and shorts.",
  },
  {
    title: "Oracle dependence",
    body: "Prices come from Pyth. Trades need a price newer than the market’s age limit, and there is a short window between a move and the next published update.",
  },
  {
    title: "Keeper dependence and gaps",
    body: "A position only sheds size when a keeper rebalances it. If keepers stall or price gaps, it loses at its last exposure, which can exceed the band’s designed worst case, up to the full collateral.",
  },
  {
    title: "LPs can lose",
    body: "Liquidity providers take the other side of every trade. A trader’s payout is capped at their collateral plus the pool’s capital.",
  },
  {
    title: "Admin powers",
    body: "The admin can pause new positions and deposits and tune parameters within fixed bounds. No instruction lets it move user funds, and closing and LP withdrawals are never paused. The upgrade authority can change the program, so it should sit behind a multisig.",
  },
];

const FAQ = [
  {
    q: "Is this a liquidation-free perp?",
    a: "There is no liquidation price, but losses are real. The band is a schedule for cutting size: running through it loses money, by an amount you can see before you open.",
  },
  {
    q: "What happens if price gaps through the band?",
    a: "Rebalancing happens in discrete keeper steps. Across a gap the position takes the move at the exposure it held before, so the loss can be larger than the band’s worst case. Equity floors at zero, and anyone can settle a position with no equity left so its collateral returns to the pool.",
  },
  {
    q: "Who runs the keepers?",
    a: "Rebalancing is permissionless: anyone can call it for any open position. The protocol runs a keeper that refreshes Pyth prices and rebalances every market, and you can run your own alongside it.",
  },
  {
    q: "Can the protocol be paused?",
    a: "The admin can pause new risk, protocol-wide or per market: no new positions and no new deposits. Closing positions and withdrawing liquidity keep working.",
  },
  {
    q: "Where do prices come from?",
    a: "Mainnet markets read verified Pyth price updates. A market refuses prices older than its age limit, and ignores updates whose confidence interval is too wide.",
  },
  {
    q: "What does it cost?",
    a: "Each market sets its fees on-chain: a taker fee on notional when you open and close, and a rebalance fee on the size each keeper step changes. The guarded mainnet configuration uses 10 bps taker and 15–20 bps rebalance fees. Solana transaction fees apply.",
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-canvas text-fg">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas">
        <div className={clsx(CONTAINER, "flex h-14 items-center justify-between gap-6")}>
          <Link href="/" aria-label="Wickless home">
            <Wordmark />
          </Link>
          <nav aria-label="Sections" className="hidden items-center gap-6 text-[13px] text-fg-2 md:flex">
            <a href="#how-it-works" className="hover:text-fg">
              How it works
            </a>
            <a href="#liquidity" className="hover:text-fg">
              Liquidity
            </a>
            <a href="#risks" className="hover:text-fg">
              Risks
            </a>
            <a href="#faq" className="hover:text-fg">
              FAQ
            </a>
          </nav>
          <LinkButton href="/app" variant="primary" size="md">
            Open app
          </LinkButton>
        </div>
      </header>

      <main>
        <section aria-labelledby="hero-title" className={clsx(CONTAINER, "grid items-center gap-14 pb-20 pt-16 lg:grid-cols-[1fr_1.1fr] lg:pt-24")}>
          <div>
            <p className="text-[13px] text-fg-3">Perpetual futures on Solana</p>
            <h1
              id="hero-title"
              className="mt-4 text-[40px] font-medium leading-[1.05] tracking-[-0.03em] text-fg sm:text-[52px]"
            >
              Leverage without the liquidation cliff.
            </h1>
            <p className="mt-6 max-w-[34rem] text-[16px] leading-relaxed text-fg-2">
              Instead of a single liquidation price, you choose a band. As price moves into it, the position sheds size
              into USDC step by step; if price comes back, the size comes back. A wick costs a slice of the position,
              not all of it.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href="/app" variant="primary">
                Open app
              </LinkButton>
              <LinkButton href="/app?tab=replay">See a wick replay</LinkButton>
            </div>
            <p className="mt-6 text-[13px] text-fg-3">
              Unaudited beta. Markets run with caps on position size, open interest and LP capital.
            </p>
          </div>

          <figure className="rounded-md border border-line bg-surface p-5 sm:p-6">
            <div className="mb-4 flex items-baseline justify-between gap-4">
              <span className="text-[13px] font-medium text-fg">Exposure against price</span>
              <span className="text-[12px] text-fg-3">5x long, entry $200</span>
            </div>
            <ExposureDiagram />
            <div className="mt-4 border-t border-line pt-4">
              <ExposureLegend />
              <figcaption className="mt-3 text-[13px] leading-relaxed text-fg-3">
                Both positions post $200 against $1,000 of exposure. If price runs straight through the band, the
                Wickless position loses about $140 before fees and keeps the rest in USDC.
              </figcaption>
            </div>
          </figure>
        </section>

        <LiveStrip />

        <Section
          id="how-it-works"
          eyebrow="How it works"
          title="A schedule for cutting size, not a trapdoor"
          intro="Every position carries its own band. Exposure follows the band as the oracle price moves, in both directions."
        >
          <ol className="grid gap-10 sm:grid-cols-3 sm:gap-8">
            {STEPS.map((step, i) => (
              <li key={step.title}>
                <span className="text-[13px] text-fg-3">{i + 1}</span>
                <h3 className="mt-2 text-[15px] font-medium text-fg">{step.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-fg-2">{step.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 rounded-md border border-line bg-surface px-5 py-4">
            <p className="text-[13px] text-fg-3">Weight for a long with band [P_low, P_high]</p>
            <p className="mt-2 font-mono text-[14px] text-fg">
              w(P) = clamp((P − P_low) / (P_high − P_low), 0, 1)
            </p>
            <p className="mt-2 text-[13px] text-fg-3">A short mirrors it: full size below the band, none above it.</p>
          </div>
        </Section>

        <Section
          id="compare"
          eyebrow="Compared"
          title="What changes against a standard perp"
          intro="Same collateral, same leverage at entry. The difference is what happens when price moves against you."
        >
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="w-full min-w-[640px] border-collapse text-left text-[14px]">
              <thead>
                <tr className="bg-surface">
                  <th scope="col" className="w-[26%] px-4 py-3 font-normal">
                    <span className="sr-only">Situation</span>
                  </th>
                  <th scope="col" className="w-[37%] px-4 py-3 text-[13px] font-medium text-fg-2">
                    Standard perp
                  </th>
                  <th scope="col" className="px-4 py-3 text-[13px] font-medium text-fg">
                    Wickless
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON.map((row) => (
                  <tr key={row.label} className="border-t border-line align-top">
                    <th scope="row" className="px-4 py-4 text-[13px] font-normal text-fg-3">
                      {row.label}
                    </th>
                    <td className="px-4 py-4 leading-relaxed text-fg-2">{row.standard}</td>
                    <td className="px-4 py-4 leading-relaxed text-fg">{row.wickless}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        <Section
          id="liquidity"
          eyebrow="For liquidity providers"
          title="The pool is the other side"
          intro={
            <>
              Liquidity providers back every position in a market and earn its fees in return. They also carry
              traders’ winning trades.
              <span className="mt-6 block">
                <LinkButton href="/app?tab=liquidity">Provide liquidity</LinkButton>
              </span>
            </>
          }
        >
          <dl className="grid gap-x-10 sm:grid-cols-2">
            {LP_FACTS.map((fact) => (
              <div key={fact.title} className="border-t border-line pb-7 pt-5">
                <dt className="text-[15px] font-medium text-fg">{fact.title}</dt>
                <dd className="mt-2 text-[15px] leading-relaxed text-fg-2">{fact.body}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section
          id="risks"
          eyebrow="Risks and limitations"
          title="Read this before you deposit"
          intro="Wickless removes the liquidation cliff. It does not remove risk, and some of its own are new."
        >
          <dl className="grid gap-x-10 sm:grid-cols-2">
            {RISKS.map((risk) => (
              <div key={risk.title} className="border-t border-line pb-7 pt-5">
                <dt className="text-[15px] font-medium text-fg">{risk.title}</dt>
                <dd className="mt-2 text-[15px] leading-relaxed text-fg-2">{risk.body}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="faq" eyebrow="FAQ" title="Common questions">
          <div className="border-b border-line">
            {FAQ.map((item) => (
              <details key={item.q} className="group border-t border-line">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-4 text-[15px] font-medium text-fg [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <svg
                    viewBox="0 0 12 12"
                    aria-hidden
                    className="h-3 w-3 shrink-0 text-fg-3 transition-transform group-open:rotate-45"
                  >
                    <path d="M6 1v10M1 6h10" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                </summary>
                <p className="max-w-[44rem] pb-5 text-[15px] leading-relaxed text-fg-2">{item.a}</p>
              </details>
            ))}
          </div>
        </Section>
      </main>

      <footer className="border-t border-line">
        <div className={clsx(CONTAINER, "flex flex-col gap-6 py-10 sm:flex-row sm:items-center sm:justify-between")}>
          <div>
            <Wordmark />
            <p className="mt-2 text-[13px] text-fg-3">
              Perpetuals with a protection band instead of a liquidation price. Unaudited beta software.
            </p>
          </div>
          <nav aria-label="App" className="flex gap-6 text-[13px] text-fg-2">
            <Link href="/app" className="hover:text-fg">
              Trade
            </Link>
            <Link href="/app?tab=liquidity" className="hover:text-fg">
              Liquidity
            </Link>
            <Link href="/app?tab=replay" className="hover:text-fg">
              Replay
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
