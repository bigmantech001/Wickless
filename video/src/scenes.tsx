import React from "react";
import { Img, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { BAND_HIGH, BAND_LOW, Chart, ENTRY, LIQ, priceAt, weightAt } from "./Chart";
import { C, mono, sans } from "./theme";
import { Browser, Fill, Mono, Say, Tag, clamp, expo, markOf, ramp, soft, useCue } from "./ui";

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const HEAD: React.CSSProperties = { position: "absolute", left: 150, top: 104 };
const TAG: React.CSSProperties = { position: "absolute", left: 150, top: 58 };

/** The position's status readout, top right of the chart. */
const Ticket: React.FC<{ rows: [string, string, string?][]; state: string; tone: string }> = ({ rows, state, tone }) => (
  <div style={{ position: "absolute", right: 150, top: 58, width: 520, border: `1px solid ${C.lineStrong}`, background: C.surface, fontFamily: mono }}>
    <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 18px", borderBottom: `1px solid ${C.lineStrong}`, fontSize: 17, letterSpacing: "0.1em" }}>
      <span style={{ color: C.fg2 }}>SOL-PERP · LONG 5x</span>
      <span style={{ color: tone, fontWeight: 700 }}>{state}</span>
    </div>
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${rows.length}, 1fr)` }}>
      {rows.map(([k, v, col], i) => (
        <div key={k} style={{ padding: "12px 18px", borderLeft: i ? `1px solid ${C.line}` : undefined }}>
          <div style={{ fontSize: 13, letterSpacing: "0.14em", color: C.fg3 }}>{k}</div>
          <div style={{ fontSize: 26, fontWeight: 700, color: col ?? C.fg, marginTop: 4 }}>{v}</div>
        </div>
      ))}
    </div>
  </div>
);

// 01 ─ The problem: a wick liquidates a trade that was right.
export const Open: React.FC = () => {
  const { f, rel, line } = useCue("open");
  const drop = rel("drops"), back = rel("Then"), l2 = line(2);
  const upto = f < drop ? ramp(f, 4, drop, 0, 13) : f < back ? ramp(f, drop, back, 13, 25, soft) : ramp(f, back, l2 - 6, 25, 52, soft);
  const liqIdx = 21.5;
  const dead = upto >= liqIdx;
  const price = priceAt(upto - 1);
  const equity = 200 + 5 * (price - ENTRY);
  const flash = dead ? interpolate(upto, [liqIdx, liqIdx + 1.2], [0.5, 0], clamp) : 0;
  return (
    <Fill>
      <Tag n="01" style={TAG}>the problem</Tag>
      <Chart upto={upto} liqLine={ramp(f, rel("five"), rel("five") + 10)} liquidatedAt={liqIdx} />
      <div style={{ position: "absolute", inset: 0, background: C.down, opacity: flash }} />
      <Ticket
        state={dead ? "LIQUIDATED" : "OPEN"}
        tone={dead ? C.down : C.up}
        rows={[["COLLATERAL", "$200.00"], ["PRICE", price.toFixed(2)], ["EQUITY", dead ? "$0.00" : usd(equity), dead ? C.down : equity < 200 ? C.down : C.fg]]}
      />
      <Say at={line(0)} out={drop} style={HEAD}>Long SOL at $200. 5x.</Say>
      <Say at={drop} out={back} style={HEAD} color={C.down}>−17% in minutes.</Say>
      <Say at={back} out={l2} style={HEAD}>Then it comes back.</Say>
      <Say at={l2} out={rel("liquidated")} style={HEAD}>You were right.</Say>
      <Say at={rel("liquidated")} style={HEAD} color={C.down}>You were liquidated anyway.</Say>
    </Fill>
  );
};

/** Position size against price: a cliff for a standard perp, a ramp for a band. `t` morphs 0 → 1. */
const SizeCurve: React.FC<{ t: number; dot?: number }> = ({ t, dot }) => {
  const W = 1180, H = 520, L = 150, Tp = 380;
  const x = (p: number) => L + ((205 - p) / (205 - 152)) * W; // price falls to the right
  const y = (w: number) => Tp + H - w * H;
  const k1 = LIQ + (BAND_HIGH - LIQ) * t, k2 = LIQ + (BAND_LOW - LIQ) * t;
  const col = t > 0.5 ? C.band : C.down;
  const size = (p: number) => (p >= k1 ? 1 : p <= k2 ? 0 : (p - k2) / (k1 - k2));
  return (
    <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
      {t > 0 && <rect x={x(k1)} width={x(k2) - x(k1)} y={Tp} height={H} fill={C.band} opacity={0.12 * t} />}
      <line x1={L} x2={L + W} y1={y(0)} y2={y(0)} stroke={C.lineStrong} />
      <line x1={L} x2={L} y1={Tp} y2={y(0)} stroke={C.lineStrong} />
      {[200, 190, 180, 170, 160].map((p) => (
        <text key={p} x={x(p)} y={y(0) + 34} fill={C.fg3} fontFamily={mono} fontSize={18} textAnchor="middle">{p}</text>
      ))}
      <text x={L + W + 20} y={y(0) + 34} fill={C.fg3} fontFamily={mono} fontSize={16} letterSpacing="2">PRICE ↓</text>
      <text x={L - 16} y={y(1) + 6} fill={C.fg3} fontFamily={mono} fontSize={18} textAnchor="end">100%</text>
      <text x={L - 16} y={y(0) + 6} fill={C.fg3} fontFamily={mono} fontSize={18} textAnchor="end">0%</text>
      <text x={L} y={Tp - 22} fill={C.fg3} fontFamily={mono} fontSize={16} letterSpacing="2">POSITION SIZE</text>
      <polyline points={`${x(205)},${y(1)} ${x(k1)},${y(1)} ${x(k2)},${y(0)} ${x(152)},${y(0)}`} fill="none" stroke={col} strokeWidth={5} strokeLinejoin="miter" />
      {dot != null && <circle cx={x(dot)} cy={y(size(dot))} r={13} fill={C.fg} stroke={C.canvas} strokeWidth={4} />}
    </svg>
  );
};

// 02 ─ Why: one price decides everything.
export const Why: React.FC = () => {
  const { f, rel } = useCue("why");
  const fall = rel("Touch");
  const dot = f < fall ? ramp(f, 10, fall, 203, 171, soft) : ramp(f, fall, rel("gone."), 171, 166.5);
  const gone = f >= rel("gone.") - 2;
  return (
    <Fill>
      <Tag n="02" style={TAG}>why it happens</Tag>
      <Say at={6} out={fall} style={HEAD}>One liquidation price.</Say>
      <Say at={fall} out={rel("It", 1)} style={HEAD} color={C.down}>Touch it once: 100% → 0%.</Say>
      <Say at={rel("It", 1)} style={HEAD}>The recovery happens without you.</Say>
      <SizeCurve t={0} dot={dot} />
      <Mono size={20} color={C.down} style={{ position: "absolute", left: 150 + ((205 - LIQ) / 53) * 1180 + 18, top: 392, opacity: ramp(f, 14, 24) }}>liquidation price {LIQ}.00</Mono>
      {gone && <Mono size={20} color={C.down} style={{ position: "absolute", left: 150 + ((205 - LIQ) / 53) * 1180 + 18, top: 838 }}>position closed · collateral gone</Mono>}
    </Fill>
  );
};

// 03 ─ The idea: the line becomes a band, and size becomes a function of price.
export const Idea: React.FC = () => {
  const { f, rel, line, lineEnd } = useCue("idea");
  const cut = line(1) - 4;
  if (f < cut) {
    const t = ramp(f, rel("band."), rel("band.") + 26, 0, 1, soft);
    return (
      <Fill>
        <Tag n="03" style={TAG}>the idea</Tag>
        <Say at={4} style={HEAD}>
          Replace the line with a <span style={{ color: C.band }}>band</span>.
        </Say>
        <SizeCurve t={t} />
        <Mono size={20} color={C.band} style={{ position: "absolute", left: 150 + ((205 - BAND_HIGH) / 53) * 1180 + 18, top: 392, opacity: t }}>
          band {BAND_LOW}.00 – {BAND_HIGH}.00 · size shrinks gradually
        </Mono>
      </Fill>
    );
  }
  const when = rel("When"), end = lineEnd(1);
  const upto = f < when ? ramp(f, cut, when, 11, 25, soft) : ramp(f, when, end + 10, 25, 52, soft);
  const price = priceAt(upto - 1);
  const w = weightAt(price);
  const SEG = 24;
  return (
    <Fill>
      <Tag n="03" style={TAG}>the idea</Tag>
      <Chart upto={upto} band={1} />
      <div style={{ position: "absolute", right: 150, top: 58, width: 520, border: `1px solid ${C.lineStrong}`, background: C.surface, fontFamily: mono, padding: "14px 18px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 17, letterSpacing: "0.1em" }}>
          <span style={{ color: C.fg2 }}>POSITION SIZE</span>
          <span style={{ color: C.up, fontWeight: 700 }}>OPEN</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 12 }}>
          <div style={{ fontSize: 44, fontWeight: 700, color: w < 1 ? C.band : C.fg, width: 130 }}>{Math.round(w * 100)}%</div>
          <div style={{ display: "flex", gap: 4, flex: 1 }}>
            {Array.from({ length: SEG }, (_, i) => (
              <span key={i} style={{ flex: 1, height: 34, background: i < Math.round(w * SEG) ? C.band : C.line }} />
            ))}
          </div>
        </div>
      </div>
      <Say at={cut} out={when} style={HEAD}>
        Into the band: it <span style={{ color: C.band }}>shrinks</span>.
      </Say>
      <Say at={when} out={line(2)} style={HEAD}>
        Price recovers: it <span style={{ color: C.band }}>grows back</span>.
      </Say>
      <Say at={line(2)} style={HEAD}>No single price ends the trade.</Say>
    </Fill>
  );
};

const Side: React.FC<{ children: React.ReactNode; top?: number }> = ({ children, top = 250 }) => (
  <div style={{ position: "absolute", left: 1330, top, width: 480 }}>{children}</div>
);
const Fact: React.FC<{ at: number; k: string; v: string; color?: string; size?: number }> = ({ at, k, v, color = C.fg, size = 76 }) => {
  const f = useCurrentFrame();
  const p = ramp(f, at, at + 8, 0, 1, expo);
  return (
    <div style={{ opacity: p, marginBottom: 34 }}>
      <Mono size={17}>{k}</Mono>
      <div style={{ fontFamily: sans, fontWeight: 800, fontSize: size, letterSpacing: "-0.04em", color, lineHeight: 1.05, marginTop: 6 }}>{v}</div>
    </div>
  );
};

// 04 ─ Proof: the same wick as real transactions on devnet.
export const Proof: React.FC = () => {
  const { rel, line } = useCue("proof");
  // The run takes about nine seconds on chain; join it late so the result lands early in the scene.
  const landAt = line(0) + 100;
  const start = Math.max(0, markOf("replay", "done") - landAt);
  const done = markOf("replay", "done") - start;
  const scroll = markOf("replay", "scroll") - start;
  return (
    <Fill>
      <Tag n="04" style={TAG}>proof, on chain</Tag>
      <Browser name="replay" url="getwickless.vercel.app/app?tab=replay" width={1120} left={150} top={170} startFrom={start}
        cams={[{ f: 0 }, { f: done + 6 }, { f: done + 34, x: 960, y: 330, z: 1.4 }, { f: scroll }, { f: scroll + 70, x: 900, y: 480, z: 1.15 }]} />
      <Side>
        <Fact at={line(0) + 4} k="same wick · solana devnet" v="9 real transactions" size={50} />
        <Fact at={rel("zero.") - 4} k="standard perp" v="$0.00" color={C.down} />
        <Fact at={rel("keeps")} k="wickless position" v="$150.79" color={C.band} size={104} />
        <Fact at={rel("keeps") + 30} k="of $200 collateral, after the same move" v="" size={1} />
      </Side>
    </Fill>
  );
};

// 05 ─ Product: one click, your own band, a card to share.
export const Product: React.FC = () => {
  const { f, line } = useCue("product");
  const a = line(1) - 6, b = line(2) - 6;
  const heroStart = Math.max(0, markOf("hero", "click") - 62);
  const appStart = Math.max(0, markOf("app", "open") - (b - a) + 50);
  const closeStart = markOf("app", "toTable") - 6;
  const shot = f < a ? 0 : f < b ? 1 : 2;
  const title = ["One click. No wallet.", "Place the band yourself.", "Close it. Share it."][shot];
  const sub = ["A funded demo account opens a real position on devnet.", "The form shows the liquidation price your band replaces.", "Every closed trade gets a card, read from chain."][shot];
  return (
    <Fill>
      <Tag n="05" style={TAG}>the product</Tag>
      {shot === 0 && <Browser name="hero" url="getwickless.vercel.app" width={1120} left={150} top={170} startFrom={heroStart} cams={[{ f: 0 }, { f: 30 }, { f: 62, x: 1230, y: 560, z: 1.45 }]} />}
      {shot === 1 && <SeqShift from={a}><Browser name="app" url="getwickless.vercel.app/app" width={1120} left={150} top={170} startFrom={appStart} stopAt={markOf("app", "toTable") - 8} cams={[{ f: 0, x: 1100, y: 420, z: 1.25 }, { f: 50, x: 1260, y: 400, z: 1.6 }]} /></SeqShift>}
      {shot === 2 && <SeqShift from={b}><Browser name="app" url="getwickless.vercel.app/app" width={1120} left={150} top={170} startFrom={closeStart} cams={[{ f: 0, x: 800, y: 640, z: 1.45 }, { f: 40, x: 800, y: 640, z: 1.45 }, { f: 85, x: 800, y: 450, z: 1.3 }]} /></SeqShift>}
      <Side top={300}>
        <Say at={shot === 0 ? 4 : shot === 1 ? a : b} size={58}>{title}</Say>
        <div style={{ fontFamily: sans, fontSize: 27, lineHeight: 1.4, color: C.fg2, marginTop: 22, opacity: ramp(f, (shot === 0 ? 4 : shot === 1 ? a : b) + 10, (shot === 0 ? 4 : shot === 1 ? a : b) + 20) }}>{sub}</div>
      </Side>
    </Fill>
  );
};

/** Restarts the local clock for a shot that begins mid-scene. */
const SeqShift: React.FC<{ from: number; children: React.ReactNode }> = ({ from, children }) => (
  <Sequence from={from} layout="none">{children}</Sequence>
);

const Bar: React.FC<{ at: number; label: string; pct: number; color: string }> = ({ at, label, pct, color }) => {
  const f = useCurrentFrame();
  const p = ramp(f, at, at + 26, 0, 1, expo);
  return (
    <div style={{ marginBottom: 40, opacity: ramp(f, at, at + 6) }}>
      <Mono size={17}>{label}</Mono>
      <div style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 10 }}>
        <div style={{ height: 46, width: 400 * (pct / 100) * p, background: color }} />
        <div style={{ fontFamily: sans, fontWeight: 800, fontSize: 64, letterSpacing: "-0.04em", color }}>{(pct * p).toFixed(1)}%</div>
      </div>
    </div>
  );
};

// 06 ─ Evidence: the Wick Atlas.
export const Atlas: React.FC = () => {
  const { rel, line } = useCue("atlas");
  const start = Math.max(0, markOf("atlas", "scroll") - 70);
  return (
    <Fill>
      <Tag n="06" style={TAG}>wick atlas</Tag>
      <Browser name="atlas" url="getwickless.vercel.app/atlas" width={1120} left={150} top={170} startFrom={start} stopAt={markOf("atlas", "scroll") + 120} cams={[{ f: 0 }, { f: 200, x: 700, y: 480, z: 1.2 }]} />
      <Side top={230}>
        <Fact at={line(0) + 6} k="sol · binance 1-minute candles since 2023" v="14 worst days" size={58} />
        <Bar at={rel("tight")} label="tight band · avg. collateral kept" pct={63.9} color={C.band} />
        <Bar at={rel("standard")} label="standard perp · avg. collateral kept" pct={16.5} color={C.down} />
        <Mono size={15} style={{ lineHeight: 1.6 }}>A model in the browser, not the program. 5x, band 2–4% from entry.</Mono>
      </Side>
    </Fill>
  );
};

/** Solana's official mark, top right of every "why Solana" shot. */
const SolBadge: React.FC = () => (
  <div style={{ position: "absolute", right: 150, top: 52, display: "flex", alignItems: "center", gap: 16 }}>
    <Img src={staticFile("logos/solana-sol-logo.svg")} style={{ width: 46 }} />
    <Mono size={20} color={C.fg2}>built on solana</Mono>
  </div>
);

// 07 ─ Why Solana.
export const Solana: React.FC = () => {
  const { f, rel, line } = useCue("solana");
  const l1 = line(1) - 4, l2 = line(2) - 4, l3 = line(3) - 4;
  if (f < l1) {
    const many = rel("many");
    const upto = ramp(f, many - 20, l1 - 10, 11, 50, soft);
    const marks = [13, 15, 16.5, 18, 19, 20, 21, 22, 23, 24, 25.5, 27, 28.5, 30, 31.5, 33];
    if (f < many - 4) {
      const p = ramp(f, 2, 20, 0, 1, expo);
      return (
        <Fill>
          <Tag n="07" style={TAG}>why solana</Tag>
          <div style={{ position: "absolute", left: 150, top: 330, display: "flex", alignItems: "center", gap: 90 }}>
            <Img src={staticFile("logos/solana-sol-logo.svg")} style={{ width: 330, opacity: p, transform: `scale(${0.94 + 0.06 * p})` }} />
            <div>
              <Say at={line(0)} size={112}>Why we built</Say>
              <Say at={line(0)} size={112}>on Solana.</Say>
            </div>
          </div>
        </Fill>
      );
    }
    return (
      <Fill>
        <Tag n="07" style={TAG}>why solana</Tag>
        <SolBadge />
        <Say at={many - 4} style={HEAD}>
          A band needs <span style={{ color: C.band }}>many small trades</span>, fast.
        </Say>
        <Chart upto={upto} band={1}>
          {marks.filter((m) => m < upto).map((m) => (
            <rect key={m} x={150 + 20 + ((1560 - 150 - 40) / 56) * (m + 0.5) - 5} y={942} width={10} height={22} fill={C.band} />
          ))}
          <text x={1560} y={960} fill={C.fg3} fontFamily={mono} fontSize={17} letterSpacing="2" textAnchor="end">ILLUSTRATION · ONE MARK = ONE REBALANCE</text>
        </Chart>
      </Fill>
    );
  }
  if (f < l2) {
    return (
      <Fill>
        <Tag n="07" style={TAG}>why solana</Tag>
        <SolBadge />
        <div style={{ position: "absolute", left: 150, top: 300, display: "flex", gap: 150 }}>
          <div>
            <Mono size={20}>fee per rebalance</Mono>
            <Say at={rel("fraction") - 6} size={150} color={C.band}>5,000 lamports</Say>
            <div style={{ fontFamily: sans, fontSize: 34, color: C.fg2, marginTop: 14, opacity: ramp(f, rel("cent,"), rel("cent,") + 8) }}>a fraction of a cent</div>
          </div>
        </div>
        <div style={{ position: "absolute", left: 150, top: 680 }}>
          <Mono size={20} style={{ opacity: ramp(f, rel("settles") - 6, rel("settles")) }}>settles in</Mono>
          <Say at={rel("settles")} size={110}>about a second</Say>
        </div>
      </Fill>
    );
  }
  if (f < l3) {
    const Node: React.FC<{ at: number; x: number; k: string; v: string; col?: string }> = ({ at, x, k, v, col = C.fg }) => (
      <div style={{ position: "absolute", left: x, top: 420, width: 440, border: `1px solid ${C.lineStrong}`, background: C.surface, padding: "26px 28px", opacity: ramp(f, at, at + 8) }}>
        <Mono size={17} color={col}>{k}</Mono>
        <div style={{ fontFamily: sans, fontSize: 30, lineHeight: 1.3, color: C.fg, marginTop: 12 }}>{v}</div>
      </div>
    );
    return (
      <Fill>
        <Tag n="07" style={TAG}>why solana</Tag>
        <SolBadge />
        <Say at={l2} style={HEAD}>Three roles, one program.</Say>
        <Node at={l2 + 4} x={150} k="trader" v="Opens a band position and pays a fee on every size change." />
        <Node at={rel("Keepers")} x={740} k="keeper" v="Calls rebalance when price moves. Permissionless: anyone can run one." col={C.band} />
        <Node at={rel("Liquidity")} x={1330} k="liquidity provider" v="Takes the other side of every band and earns those fees." col={C.up} />
      </Fill>
    );
  }
  return (
    <Fill>
      <Tag n="07" style={TAG}>why solana</Tag>
      <SolBadge />
      <SeqShift from={l3}><Browser name="blink" url="getwickless.vercel.app/blink" width={1120} left={150} top={170} cams={[{ f: 0 }, { f: 50, x: 620, y: 620, z: 1.25 }]} /></SeqShift>
      <Side top={300}>
        <Fact at={l3 + 4} k="oracle" v="Pyth" size={84} />
        <Fact at={rel("Blink.") - 26} k="solana action" v="Opens from a Blink" size={56} color={C.band} />
      </Side>
    </Fill>
  );
};

// 08 ─ Where it stands.
export const Honest: React.FC = () => {
  const { rel } = useCue("honest");
  const start = Math.max(0, markOf("warn", "warning") - rel("Main") - 4);
  return (
    <Fill>
      <Tag n="08" style={TAG}>where it stands</Tag>
      <Browser name="warn" url="getwickless.vercel.app/app" width={1120} left={150} top={170} startFrom={start} stopAt={markOf("warn", "tick") - 20}
        cams={[{ f: 0 }, { f: rel("Main") }, { f: rel("Main") + 34, x: 800, y: 500, z: 1.35 }]} />
      <Side top={260}>
        <Fact at={rel("live") - 4} k="today" v="Live on devnet" size={56} color={C.band} />
        <Fact at={rel("unaudited.") - 4} k="security" v="Unaudited" size={56} />
        <Fact at={rel("Main")} k="next" v="Mainnet, capped beta" size={50} color={C.down} />
      </Side>
    </Fill>
  );
};

// 09 ─ Close: the logo is the product. A candle whose wick is caught by the band.
export const Close: React.FC = () => {
  const { f, rel } = useCue("close");
  const drop = ramp(f, 6, 30, 0, 1, expo);
  const S = 15;
  return (
    <Fill>
      <svg width={24 * S} height={24 * S} viewBox="0 0 24 24" style={{ position: "absolute", left: 960 - 12 * S, top: 190 }}>
        <rect x={0.5} y={0.5} width={23} height={23} fill="none" stroke={C.bandDim} strokeWidth={0.3} />
        <rect x={11.25} y={3} width={1.5} height={4} fill={C.fg} />
        <rect x={7.5} y={7} width={9} height={9} fill={C.fg} />
        <rect x={11.25} y={16} width={1.5} height={2 * drop} fill={C.fg} opacity={drop < 1 ? 1 : 0} />
        <rect x={4} y={18} width={16} height={2} fill={C.band} opacity={ramp(f, 22, 30)} />
      </svg>
      <div style={{ position: "absolute", left: 0, right: 0, top: 590, textAlign: "center" }}>
        <Say at={rel("Wickless.") - 2} size={128}>Wickless</Say>
        <div style={{ fontFamily: sans, fontSize: 42, color: C.fg2, marginTop: 18, letterSpacing: "-0.02em", opacity: ramp(f, rel("Perps") - 2, rel("Perps") + 8) }}>
          Perps without the liquidation wick.
        </div>
        <div style={{ marginTop: 54, display: "flex", justifyContent: "center", alignItems: "center", gap: 18, opacity: ramp(f, rel("wick.") + 6, rel("wick.") + 16) }}>
          <Mono size={24} color={C.band}>getwickless.vercel.app · live on</Mono>
          <Img src={staticFile("logos/solana-sol-logo.svg")} style={{ width: 34 }} />
          <Mono size={24} color={C.band}>solana devnet</Mono>
        </div>
      </div>
    </Fill>
  );
};
