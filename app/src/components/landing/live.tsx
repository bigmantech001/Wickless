"use client";

import React, { useEffect, useState } from "react";
import { formatCompactUsd, shortAddress } from "../../lib/band-math";
import { clusterLabel, explorerUrl } from "../../lib/explorer";
import type { WicklessOverview } from "../../lib/types";
import { cx } from "../ui";

/** Overview from the app server, refreshed every 15 s. Null until (and unless) it answers. */
export function useLiveOverview(): WicklessOverview | null {
  const [data, setData] = useState<WicklessOverview | null>(null);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/overview", { cache: "no-store" });
        if (!res.ok) return;
        const next = (await res.json()) as WicklessOverview;
        if (!cancelled) setData(next);
      } catch {
        // Offline: keep whatever we had.
      }
    }
    void load();
    const id = window.setInterval(load, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);
  return data;
}

/** Network / program / stack status cells under the hero copy. */
export function StatusPanel({ data, className }: { data: WicklessOverview | null; className?: string }) {
  const online = Boolean(data?.online && data.markets.length > 0);
  return (
    <div data-label="sys.status" className={cx("frame grid grid-cols-2 sm:grid-cols-[auto_auto_1fr]", className)}>
      <Cell k="Network" className="col-span-2 sm:col-span-1">
        <span className={cx("led", data ? (data.online ? "led-on" : "led-off") : "")} />
        Solana {data ? clusterLabel(data.cluster).toLowerCase() : "…"}
        {data?.online && <b className="font-semibold text-band">#{data.slot.toLocaleString("en-US")}</b>}
      </Cell>
      <Cell k="Program" className="border-t border-line sm:border-l sm:border-t-0">
        <span className={cx("led", online ? "led-band" : "")} />
        {data ? (
          online ? (
            <a className="hover:text-fg" href={explorerUrl("address", data.programId, data.cluster, data.rpcUrl)} target="_blank" rel="noreferrer">
              {shortAddress(data.programId)}
            </a>
          ) : (
            "offline"
          )
        ) : (
          "…"
        )}
      </Cell>
      <Cell k="Stack" className="border-l border-t border-line sm:border-t-0">
        Anchor <span className="text-band">·</span> Pyth <span className="text-band">·</span> USDC
      </Cell>
    </div>
  );
}

function Cell({ k, children, className }: { k: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cx("flex min-w-0 flex-col gap-1.5 px-4 pb-3 pt-4", className)}>
      <span className="kicker !text-[10px]">{k}</span>
      <span className="flex items-center gap-2 whitespace-nowrap font-mono text-[12.5px] text-fg-2">{children}</span>
    </div>
  );
}

/** Live protocol numbers. Shows dashes, never invented numbers, until the program answers. */
export function StatStrip({ data }: { data: WicklessOverview | null }) {
  const live = data?.online ? data : null;
  const items: [string, string][] = [
    ["Markets live", live ? String(live.markets.length) : "—"],
    ["LP capital", live ? formatCompactUsd(live.markets.reduce((s, m) => s + m.lpValue, 0)) : "—"],
    ["Positions opened", live ? live.markets.reduce((s, m) => s + m.totalPositions, 0).toLocaleString("en-US") : "—"],
    ["Band rebalances", live ? live.markets.reduce((s, m) => s + m.rebalanceCount, 0).toLocaleString("en-US") : "—"],
  ];
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" data-reveal-group>
      {items.map(([k, v]) => (
        <div key={k} data-label="stat" className="frame frame-hover px-5 pb-4 pt-5">
          <div className="kicker">{k}</div>
          <div className="glow-band mt-2 font-mono text-[28px] font-bold tracking-tight text-band">{v}</div>
        </div>
      ))}
    </div>
  );
}
