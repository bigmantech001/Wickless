"use client";

import React, { useEffect, useState } from "react";
import { formatSignedUsd } from "../lib/band-math";
import type { BandPositionView } from "../lib/types";
import { Button, ButtonLink, Spinner } from "./ui";

/** Share sheet for a position's PnL card: the image, plus X, copy-link and download. */
export function TradeCardModal({ position, onClose }: { position: BandPositionView; onClose: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [copied, setCopied] = useState(false);
  // Busts any cached copy taken while the position was still open.
  const [stamp] = useState(() => Date.now());
  const image = `/api/card/${position.address}?v=${stamp}`;
  const pnl = position.isOpen ? position.unrealizedPnl : (position.realizedPnl ?? 0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pageUrl = () => `${window.location.origin}/t/${position.address}`;
  const shareOnX = () => {
    const text = `${formatSignedUsd(pnl)} on ${position.symbol} ${position.isLong ? "long" : "short"} with a Wickless band. No liquidation price, just a band that shrinks the position through a wick.`;
    window.open(`https://x.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(pageUrl())}`, "_blank", "noopener,noreferrer");
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pageUrl());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      window.prompt("Copy this link", pageUrl());
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-label="Share trade card">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-canvas/80 backdrop-blur-sm" />
      <div data-label={position.isOpen ? "position card" : "trade closed"} className="frame frame-signal relative w-full max-w-[760px] bg-surface p-3 sm:p-4">
        <div className="relative aspect-[1200/630] w-full overflow-hidden border border-line bg-canvas">
          {!loaded && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 font-mono text-[12px] text-fg-3">
              <Spinner /> Reading the position from chain…
            </div>
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image} alt={`${position.symbol} trade card`} onLoad={() => setLoaded(true)} className="block h-full w-full" />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={shareOnX}>
            Share on X
          </Button>
          <Button onClick={copy}>{copied ? "Link copied" : "Copy link"}</Button>
          <ButtonLink href={`/api/card/${position.address}?download=1`} download>
            Download PNG
          </ButtonLink>
          <ButtonLink href={`/t/${position.address}`} target="_blank" rel="noreferrer" className="max-sm:hidden">
            Open page ↗
          </ButtonLink>
          <Button className="ml-auto" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </div>
  );
}
