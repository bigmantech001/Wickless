"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import { ButtonLink, Spinner, Tag, cx } from "./ui";

interface ActionCard {
  icon: string;
  title: string;
  description: string;
  links?: { actions: { label: string; parameters?: { name: string; label: string }[] }[] };
}

const subscribe = () => () => {};
const useOrigin = () => useSyncExternalStore(subscribe, () => window.location.origin, () => "");

/** Human-facing page for the Blink: preview, share on X, open in a Blink client. */
export function BlinkPage() {
  const origin = useOrigin();
  const [card, setCard] = useState<ActionCard | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/actions/band")
      .then((r) => r.json())
      .then((c: ActionCard) => !cancelled && setCard(c))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const blinkUrl = `${origin}/blink`;
  const actionUrl = `solana-action:${origin}/api/actions/band`;
  const dial = `https://dial.to/?action=${encodeURIComponent(actionUrl)}`;
  const tweet = `https://x.com/intent/tweet?text=${encodeURIComponent(
    "A 5x SOL long that shrinks through a wick instead of getting liquidated. Open one with a price band:"
  )}&url=${encodeURIComponent(blinkUrl)}`;

  return (
    <div className="wrap pb-20 pt-12 sm:pt-16">
      <div className="flex items-center gap-3 font-mono text-[12px] uppercase tracking-[0.16em]">
        <span className="text-band">[blink]</span>
        <span className="text-fg-3">/ solana action</span>
        <span className="inline-block h-3 w-[7px] animate-blink bg-band" aria-hidden />
        <span className="h-px flex-1 bg-gradient-to-r from-line-strong to-transparent" aria-hidden />
      </div>
      <h1 className="mt-5 max-w-[16ch] text-[clamp(40px,6vw,80px)] font-extrabold leading-[0.95] tracking-[-0.045em] text-fg">
        Open a band from <span className="glow-band text-band">anywhere.</span>
      </h1>
      <p className="mt-5 max-w-[64ch] text-[16px] leading-relaxed text-fg-2 sm:text-[17px]">
        This link is a Solana Action. Opened in a Blink-aware wallet or client, or seen on X with a Blink-enabled wallet extension, it unfurls
        into a card that opens a SOL band position in one signature, without visiting this site.
      </p>

      <div className="mt-10 grid gap-5 lg:grid-cols-[440px_minmax(0,1fr)]">
        <div data-label="card preview" className="frame frame-signal p-4">
          {card ? (
            <div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={card.icon} alt="" className="block aspect-square w-full border border-line" />
              <div className="mt-4 text-[16px] font-bold text-fg">{card.title}</div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-fg-2">{card.description}</p>
              <div className="mt-4 grid gap-2">
                {card.links?.actions.map((a) => (
                  <div
                    key={a.label}
                    className={cx(
                      "flex h-9 items-center justify-center border font-mono text-[12px] font-semibold",
                      a.parameters ? "border-line-strong text-fg-2" : "border-band bg-band-soft text-band"
                    )}
                  >
                    {a.parameters ? `${a.label} · ${a.parameters.map((p) => p.name).join(" + ")}` : a.label}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex aspect-square items-center justify-center gap-2 text-[13px] text-fg-3">
              <Spinner /> Loading the action
            </div>
          )}
        </div>

        <div className="grid content-start gap-5">
          <div data-label="share" className="frame p-6">
            <div className="kicker">Blink URL</div>
            <div className="mt-2 flex items-stretch border border-line-strong">
              <code className="flex min-w-0 flex-1 items-center truncate bg-raised px-3 font-mono text-[13px] text-fg">{blinkUrl}</code>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(blinkUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="border-l border-line-strong px-4 font-mono text-[12px] font-semibold text-band hover:bg-band-soft"
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <div className="mt-5 flex flex-wrap gap-3">
              <ButtonLink href={tweet} target="_blank" rel="noreferrer" variant="primary" size="lg">
                Share on X
              </ButtonLink>
              <ButtonLink href={dial} target="_blank" rel="noreferrer" size="lg">
                Open in dial.to
              </ButtonLink>
            </div>
          </div>
          <div data-label="how it works" className="frame p-6">
            <ol className="space-y-3 text-[14px] leading-relaxed text-fg-2">
              {[
                ["GET", "The client fetches the card from /api/actions/band: image, title and buttons."],
                ["POST", "On click it sends your wallet address; the server builds an open_band_position transaction against the live mark."],
                ["SIGN", "Your wallet signs it. On devnet a faucet button mints test USDC first, co-signed by the mint authority."],
              ].map(([k, v]) => (
                <li key={k} className="grid grid-cols-[56px_1fr] gap-3">
                  <Tag tone="band" className="justify-center">
                    {k}
                  </Tag>
                  <span>{v}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
