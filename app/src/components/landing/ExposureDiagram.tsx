// Exposure vs price for a 5x long at $200: a standard perp's liquidation cliff against a
// Wickless band. Pure SVG, server-renderable.

const ENTRY = 200;
const BAND_LOW = 164;
const BAND_HIGH = 180;
const HARD_LIQ = 170; // $200 collateral, $1,000 notional, 5% maintenance: 200 - 150 / 5

const P_MIN = 150;
const P_MAX = 210;
const LEFT = 44;
const RIGHT = 508;
const TOP = 28;
const BOTTOM = 236;

const x = (price: number) => LEFT + ((price - P_MIN) / (P_MAX - P_MIN)) * (RIGHT - LEFT);
const y = (exposurePct: number) => BOTTOM - (exposurePct / 100) * (BOTTOM - TOP);

const C = {
  fg: "var(--color-fg)",
  fg2: "var(--color-fg-2)",
  fg3: "var(--color-fg-3)",
  line: "var(--color-line)",
  band: "var(--color-band)",
  bandSoft: "var(--color-band-soft)",
  down: "var(--color-down)",
};

const X_TICKS: { price: number; color: string; note?: string }[] = [
  { price: 150, color: C.fg3 },
  { price: BAND_LOW, color: C.band },
  { price: HARD_LIQ, color: C.down },
  { price: BAND_HIGH, color: C.band },
  { price: 190, color: C.fg3 },
  { price: ENTRY, color: C.fg2, note: "entry" },
  { price: 210, color: C.fg3 },
];

export function ExposureDiagram() {
  const standard = `M ${x(P_MAX)} ${y(100)} H ${x(HARD_LIQ)} M ${x(HARD_LIQ)} ${y(0)} H ${x(P_MIN)}`;
  const wickless = `M ${x(P_MIN)} ${y(0)} H ${x(BAND_LOW)} L ${x(BAND_HIGH)} ${y(100)} H ${x(P_MAX)}`;

  return (
    <svg
      viewBox="0 0 520 280"
      role="img"
      aria-labelledby="exposure-diagram-title exposure-diagram-desc"
      className="h-auto w-full"
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      <title id="exposure-diagram-title">Exposure against price for a 5x long entered at $200</title>
      <desc id="exposure-diagram-desc">
        A standard perpetual holds full exposure until its liquidation price of $170, then drops to zero. The Wickless
        position holds full exposure above $180 and reduces it linearly to zero at $164.
      </desc>

      {/* Band */}
      <rect x={x(BAND_LOW)} y={TOP} width={x(BAND_HIGH) - x(BAND_LOW)} height={BOTTOM - TOP} fill={C.bandSoft} />
      <line x1={x(BAND_LOW)} x2={x(BAND_LOW)} y1={TOP} y2={BOTTOM} stroke={C.band} strokeWidth={1} />
      <line x1={x(BAND_HIGH)} x2={x(BAND_HIGH)} y1={TOP} y2={BOTTOM} stroke={C.band} strokeWidth={1} />
      <text x={(x(BAND_LOW) + x(BAND_HIGH)) / 2} y={TOP - 10} textAnchor="middle" fontSize={11} fill={C.band}>
        Band
      </text>

      {/* Gridlines and exposure axis */}
      {[0, 50, 100].map((pct) => (
        <g key={pct}>
          <line x1={LEFT} x2={RIGHT} y1={y(pct)} y2={y(pct)} stroke={C.line} strokeWidth={1} />
          <text x={LEFT - 8} y={y(pct) + 4} textAnchor="end" fontSize={11} fill={C.fg3}>
            {pct}%
          </text>
        </g>
      ))}

      {/* Entry */}
      <line x1={x(ENTRY)} x2={x(ENTRY)} y1={TOP} y2={BOTTOM} stroke={C.fg3} strokeWidth={1} strokeDasharray="2 3" />

      {/* Standard perp: full size, then the cliff */}
      <path d={standard} fill="none" stroke={C.fg3} strokeWidth={1.5} strokeDasharray="5 4" />
      <line x1={x(HARD_LIQ)} x2={x(HARD_LIQ)} y1={y(100)} y2={y(0)} stroke={C.down} strokeWidth={1.5} />
      <circle cx={x(HARD_LIQ)} cy={y(100)} r={2.5} fill={C.down} />

      {/* Wickless ramp */}
      <path d={wickless} fill="none" stroke={C.fg} strokeWidth={2} strokeLinejoin="round" />

      {/* Price axis */}
      {X_TICKS.map((t) => (
        <g key={t.price}>
          <line x1={x(t.price)} x2={x(t.price)} y1={BOTTOM} y2={BOTTOM + 4} stroke={C.fg3} strokeWidth={1} />
          <text x={x(t.price)} y={BOTTOM + 18} textAnchor="middle" fontSize={11} fill={t.color}>
            ${t.price}
          </text>
          {t.note && (
            <text x={x(t.price)} y={BOTTOM + 32} textAnchor="middle" fontSize={11} fill={C.fg3}>
              {t.note}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

export function ExposureLegend() {
  return (
    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-fg-2">
      <li className="flex items-center gap-2">
        <svg width="22" height="8" aria-hidden>
          <line x1="0" x2="22" y1="4" y2="4" stroke="var(--color-fg)" strokeWidth="2" />
        </svg>
        Wickless, band $164–$180
      </li>
      <li className="flex items-center gap-2">
        <svg width="22" height="8" aria-hidden>
          <line x1="0" x2="22" y1="4" y2="4" stroke="var(--color-fg-3)" strokeWidth="1.5" strokeDasharray="5 4" />
        </svg>
        Standard perp, liquidated at <span className="text-down">$170</span>
      </li>
    </ul>
  );
}
