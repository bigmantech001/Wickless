import { formatPrice, formatSignedUsd, formatUsd, shortAddress } from "./band-math";
import { clusterLabel } from "./explorer";
import { LogoMark, ogBackground, ogFonts } from "./og";
import type { PositionCard } from "./solana-server";

export const CARD_W = 1200;
export const CARD_H = 630;

const C = {
  canvas: "#070a11",
  line: "#1d2433",
  fg: "#eef0f4",
  fg2: "#8b94a7",
  fg3: "#586276",
  band: "#ffb224",
  bandDim: "#5c4310",
  up: "#25d695",
  down: "#ff5a5f",
};

/** Plain-language result of the trade, for the card and the share text. */
export function cardFacts(card: PositionCard) {
  const p = card.position;
  const pnl = p.isOpen ? p.unrealizedPnl : (p.realizedPnl ?? 0);
  const roi = p.collateralDeposited > 0 ? (pnl / p.collateralDeposited) * 100 : 0;
  const exit = p.isOpen ? p.currentPrice : p.lastMarkPrice;
  const side = p.isLong ? "Long" : "Short";
  // Sizing on chain leaves room for slippage, so 5x shows up as 4.98x: round near-integers.
  const near = Math.round(card.leverage);
  const lev = `${Math.abs(card.leverage - near) < 0.06 ? near : card.leverage.toFixed(1)}x`;
  const touched = p.minWeightPctSeen < 99.5;
  const story = touched
    ? p.isOpen
      ? `The band cut size to ${p.minWeightPctSeen.toFixed(0)}% at the worst point and the position is still open.`
      : `The band cut size to ${p.minWeightPctSeen.toFixed(0)}% at the worst point instead of liquidating the position.`
    : "Price never reached the band: full size the whole way.";
  const roiText = `${roi >= 0 ? "+" : ""}${roi.toFixed(1)}%`;
  return { p, pnl, roi, roiText, exit, side, lev, touched, story };
}

function Stat({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", padding: "16px 22px", borderLeft: `1px solid ${C.line}`, flexGrow: 1 }}>
      <div style={{ display: "flex", fontFamily: "JetBrains Mono", fontSize: 14, letterSpacing: 2, color: C.fg3 }}>{k}</div>
      <div style={{ display: "flex", fontFamily: "JetBrains Mono", fontSize: 26, marginTop: 8, color: tone ?? C.fg }}>{v}</div>
    </div>
  );
}

/** Price axis with the band, entry and exit, so the card shows where the trade happened. */
function BandStrip({ entry, exit, low, high, up, isOpen }: { entry: number; exit: number; low: number; high: number; up: boolean; isOpen: boolean }) {
  const W = 1072;
  const lo = Math.min(entry, exit, low);
  const hi = Math.max(entry, exit, high);
  const pad = (hi - lo) * 0.08 || hi * 0.02;
  const x = (v: number) => ((v - (lo - pad)) / (hi - lo + 2 * pad)) * W;
  const marker = (v: number, label: string, color: string, top: boolean) => (
    <div style={{ position: "absolute", left: x(v) - 60, top: top ? 0 : 40, width: 120, display: "flex", flexDirection: "column", alignItems: "center" }}>
      {!top && <div style={{ display: "flex", width: 2, height: 16, background: color }} />}
      <div style={{ display: "flex", fontFamily: "JetBrains Mono", fontSize: 13, color, letterSpacing: 1 }}>{label}</div>
      {top && <div style={{ display: "flex", width: 2, height: 16, background: color }} />}
    </div>
  );
  return (
    <div style={{ display: "flex", position: "relative", width: W, height: 74 }}>
      <div style={{ position: "absolute", left: 0, top: 36, width: W, height: 2, background: C.line, display: "flex" }} />
      <div
        style={{ position: "absolute", left: x(low), top: 28, width: Math.max(4, x(high) - x(low)), height: 18, background: "rgba(255,178,36,0.18)", border: `1px solid ${C.bandDim}`, display: "flex" }}
      />
      <div style={{ position: "absolute", left: x(low), top: 52, display: "flex", fontFamily: "JetBrains Mono", fontSize: 13, letterSpacing: 1, color: C.band }}>BAND</div>
      {marker(entry, `ENTRY ${formatPrice(entry)}`, C.fg, true)}
      {marker(exit, `${isOpen ? "MARK" : "EXIT"} ${formatPrice(exit)}`, up ? C.up : C.down, false)}
    </div>
  );
}

export async function tradeCardImage(card: PositionCard) {
  const [src, fonts] = await Promise.all([ogBackground("og-bg.jpg"), ogFonts()]);
  const f = cardFacts(card);
  const { p } = f;
  const up = f.pnl >= 0;
  const tone = up ? C.up : C.down;
  const network = clusterLabel(card.cluster).toLowerCase();

  const node = (
    <div style={{ width: CARD_W, height: CARD_H, display: "flex", position: "relative", background: C.canvas, color: C.fg, fontFamily: "Inter" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} width={CARD_W} height={CARD_H} alt="" style={{ position: "absolute", left: 0, top: 0, opacity: 0.55 }} />
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: CARD_W,
          height: CARD_H,
          display: "flex",
          backgroundImage: "linear-gradient(90deg, #070a11 0%, rgba(7,10,17,0.94) 48%, rgba(7,10,17,0.55) 100%)",
        }}
      />

      <div style={{ position: "absolute", left: 64, top: 50, right: 64, display: "flex", alignItems: "center", gap: 14 }}>
        <LogoMark size={40} />
        <div style={{ display: "flex", fontSize: 28, fontWeight: 800, letterSpacing: -1 }}>Wickless</div>
        <div style={{ display: "flex", marginLeft: "auto", gap: 10 }}>
          <div style={{ display: "flex", fontFamily: "JetBrains Mono", fontSize: 18, padding: "7px 14px", border: `1px solid ${C.line}`, background: "rgba(7,10,17,0.8)" }}>
            {p.symbol}
          </div>
          <div
            style={{
              display: "flex",
              fontFamily: "JetBrains Mono",
              fontSize: 18,
              padding: "7px 14px",
              color: p.isLong ? C.up : C.down,
              border: `1px solid ${p.isLong ? "rgba(37,214,149,0.4)" : "rgba(255,90,95,0.4)"}`,
              background: "rgba(7,10,17,0.8)",
            }}
          >
            {`${f.side.toUpperCase()} ${f.lev}`}
          </div>
        </div>
      </div>

      <div style={{ position: "absolute", left: 64, top: 132, display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontFamily: "JetBrains Mono", fontSize: 16, letterSpacing: 3, color: C.band }}>
          {p.isOpen ? "UNREALIZED PNL · OPEN" : "REALIZED PNL · CLOSED"}
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 24, marginTop: 10 }}>
          <div style={{ display: "flex", fontSize: 128, fontWeight: 800, letterSpacing: -6, lineHeight: 1, color: tone }}>{formatSignedUsd(f.pnl)}</div>
          <div style={{ display: "flex", fontFamily: "JetBrains Mono", fontSize: 34, color: tone, marginBottom: 14 }}>{f.roiText}</div>
        </div>
        <div style={{ display: "flex", fontSize: 23, fontWeight: 500, color: C.fg2, marginTop: 14 }}>{f.story}</div>
      </div>

      <div style={{ position: "absolute", left: 64, top: 368, display: "flex" }}>
        <BandStrip entry={p.entryPrice} exit={f.exit} low={p.bandLow} high={p.bandHigh} up={up} isOpen={p.isOpen} />
      </div>

      <div style={{ position: "absolute", left: 64, right: 64, top: 456, display: "flex", border: `1px solid ${C.line}`, background: "rgba(7,10,17,0.82)" }}>
        <div style={{ display: "flex", flexDirection: "column", padding: "16px 22px", flexGrow: 1 }}>
          <div style={{ display: "flex", fontFamily: "JetBrains Mono", fontSize: 14, letterSpacing: 2, color: C.fg3 }}>COLLATERAL</div>
          <div style={{ display: "flex", fontFamily: "JetBrains Mono", fontSize: 26, marginTop: 8 }}>{formatUsd(p.collateralDeposited)}</div>
        </div>
        <Stat k={p.isOpen ? "EQUITY" : "PAYOUT"} v={formatUsd(p.isOpen ? p.liveEquity : (p.settledPayout ?? 0))} />
        <Stat k="BAND" v={`${formatPrice(p.bandLow)}–${formatPrice(p.bandHigh)}`} tone={C.band} />
        <Stat k="LOWEST SIZE" v={`${p.minWeightPctSeen.toFixed(0)}%`} tone={f.touched ? C.band : C.fg} />
      </div>

      <div style={{ position: "absolute", left: 64, right: 64, bottom: 30, display: "flex", fontFamily: "JetBrains Mono", fontSize: 15, color: C.fg3 }}>
        <div style={{ display: "flex" }}>{`On-chain · Solana ${network} · position ${shortAddress(p.address)}`}</div>
        <div style={{ display: "flex", marginLeft: "auto", color: C.band }}>NO LIQUIDATION CLIFF</div>
      </div>
    </div>
  );
  return { node, fonts };
}
