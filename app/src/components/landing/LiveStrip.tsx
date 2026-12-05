"use client";

import { useEffect, useState } from "react";
import { formatCompactUsd } from "../../lib/band-math";
import { clusterLabel } from "../../lib/explorer";
import type { WicklessOverview } from "../../lib/types";

interface LiveStats {
  network: string;
  markets: number;
  lpCapital: number;
  positions: number;
  rebalances: number;
}

/** Live protocol numbers from the app server. Renders nothing unless the program answered. */
export function LiveStrip() {
  const [stats, setStats] = useState<LiveStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/overview", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as WicklessOverview;
        if (cancelled || !data.online || data.markets.length === 0) return;
        setStats({
          network: clusterLabel(data.cluster),
          markets: data.markets.length,
          lpCapital: data.markets.reduce((sum, m) => sum + m.lpValue, 0),
          positions: data.markets.reduce((sum, m) => sum + m.totalPositions, 0),
          rebalances: data.markets.reduce((sum, m) => sum + m.rebalanceCount, 0),
        });
      } catch {
        // Offline: show nothing rather than placeholder numbers.
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!stats) return null;

  const items: [string, string][] = [
    ["Network", stats.network],
    ["Markets", stats.markets.toLocaleString("en-US")],
    ["LP capital", formatCompactUsd(stats.lpCapital)],
    ["Positions opened", stats.positions.toLocaleString("en-US")],
    ["Band rebalances", stats.rebalances.toLocaleString("en-US")],
  ];

  return (
    <section aria-label="Live protocol data" className="border-t border-line">
      <dl className="mx-auto grid max-w-[1120px] grid-cols-2 gap-y-5 px-6 py-6 sm:grid-cols-5">
        {items.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[13px] text-fg-3">{label}</dt>
            <dd className="mt-1 truncate text-[17px] font-medium text-fg">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
