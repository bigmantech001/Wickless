import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Footer, TopNav } from "../../../components/LandingPage";
import { ButtonLink } from "../../../components/ui";
import { formatPrice, formatSignedUsd, formatUsd } from "../../../lib/band-math";
import { clusterLabel, explorerUrl } from "../../../lib/explorer";
import { findPositionCard } from "../../../lib/solana-server";
import { cardFacts } from "../../../lib/trade-card";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ address: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { address } = await params;
  const card = await findPositionCard(address);
  if (!card) return { title: "Position not found · Wickless" };
  const f = cardFacts(card);
  const title = `${formatSignedUsd(f.pnl)} (${f.roiText}) on ${f.p.symbol} ${f.side.toLowerCase()} ${f.lev} · Wickless`;
  const image = { url: `/api/card/${address}`, width: 1200, height: 630, alt: title };
  return {
    title,
    description: f.story,
    openGraph: { title, description: f.story, images: [image] },
    twitter: { card: "summary_large_image", title, description: f.story, images: [image] },
  };
}

export default async function TradePage({ params }: Props) {
  const { address } = await params;
  const card = await findPositionCard(address);
  if (!card) notFound();
  const f = cardFacts(card);
  const { p } = f;
  const tone = f.pnl >= 0 ? "text-up" : "text-down";
  const rows: [string, string][] = [
    ["Entry", formatPrice(p.entryPrice)],
    [p.isOpen ? "Mark" : "Exit", formatPrice(f.exit)],
    ["Band", `${formatPrice(p.bandLow)}–${formatPrice(p.bandHigh)}`],
    ["Collateral", formatUsd(p.collateralDeposited)],
    [p.isOpen ? "Equity" : "Payout", formatUsd(p.isOpen ? p.liveEquity : (p.settledPayout ?? 0))],
    ["Lowest size", `${p.minWeightPctSeen.toFixed(0)}%`],
    ["Band rebalances", String(p.rebalanceTicks)],
    ["Fees", formatUsd(p.takerFeesPaid + p.rebalanceFeesPaid)],
  ];

  return (
    <div className="relative overflow-x-clip">
      <TopNav />
      <main className="wrap pb-20 pt-10 sm:pt-14">
        <div className="kicker !text-band">
          {p.isOpen ? "Open position" : "Closed trade"} · Solana {clusterLabel(card.cluster).toLowerCase()}
        </div>
        <h1 className="mt-3 text-[clamp(34px,6vw,64px)] font-extrabold leading-[0.95] tracking-[-0.04em]">
          <span className={tone}>{formatSignedUsd(f.pnl)}</span> on {p.symbol}{" "}
          <span className="text-fg-3">
            {f.side.toLowerCase()} {f.lev}
          </span>
        </h1>
        <p className="mt-4 max-w-[60ch] text-[16px] leading-relaxed text-fg-2">{f.story}</p>

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div data-label="trade card" className="frame frame-signal self-start p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/card/${address}`} width={1200} height={630} alt={`Wickless ${p.symbol} trade card`} className="block h-auto w-full" />
          </div>
          <div className="flex flex-col gap-4">
            <div data-label="on chain" className="frame">
              {rows.map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-2.5 last:border-b-0">
                  <span className="kicker !text-[10px]">{k}</span>
                  <span className="font-mono text-[13px] text-fg">{v}</span>
                </div>
              ))}
            </div>
            <a
              href={explorerUrl("address", p.address, card.cluster, card.rpcUrl)}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-[12px] text-fg-3 transition-colors hover:text-band"
            >
              Verify the position account on Solana Explorer ↗
            </a>
            <div data-label="your turn" className="frame frame-signal p-4">
              <div className="text-[15px] font-semibold">Open your own band in one click.</div>
              <p className="mt-1 text-[13px] leading-relaxed text-fg-2">No wallet needed on devnet. A wick into the band shrinks the position instead of liquidating it.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <ButtonLink href="/#try" variant="primary">
                  Try a band
                </ButtonLink>
                <ButtonLink href="/app">Launch app</ButtonLink>
              </div>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
