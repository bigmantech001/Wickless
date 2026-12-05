// Builds public/atlas/sol.json: 12 hours of 1-minute SOL/USDT candles around each of SOL's
// largest intraday crashes (long side) and squeezes (short side) since 2023, from Binance's
// public market-data mirror. Run: node scripts/fetch-atlas.mjs
import { writeFileSync } from "node:fs";

const API = "https://data-api.binance.vision/api/v3/klines";
const DAY = 86_400_000;
const MIN = 60_000;
const HALF = 360; // minutes either side of the extreme
const CRASHES = 10;
const SQUEEZES = 4;
const SINCE = Date.UTC(2023, 0, 1);

async function klines(interval, startTime, limit = 1000) {
  const url = `${API}?symbol=SOLUSDT&interval=${interval}&startTime=${startTime}&limit=${limit}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url);
    if (res.ok) return (await res.json()).map((k) => ({ t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4] }));
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }
  throw new Error(`Binance request failed: ${url}`);
}

async function range(interval, from, to, step) {
  const out = [];
  for (let t = from; t < to; ) {
    const batch = await klines(interval, t);
    if (!batch.length) break;
    out.push(...batch.filter((k) => k.t < to));
    t = batch.at(-1).t + step;
    if (batch.length < 1000) break;
  }
  return out;
}

const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
const days = (await range("1d", SINCE, today, DAY)).filter((d) => d.t < today); // completed days only

function pick(sorted, n) {
  const out = [];
  for (const d of sorted) {
    if (out.every((x) => Math.abs(x.t - d.t) > 10 * DAY)) out.push(d);
    if (out.length === n) break;
  }
  return out;
}
const crashDays = pick([...days].sort((a, b) => (b.o - b.l) / b.o - (a.o - a.l) / a.o), CRASHES).map((d) => ({ ...d, kind: "crash" }));
const squeezeDays = pick([...days].sort((a, b) => (b.h - b.o) / b.o - (a.h - a.o) / a.o), SQUEEZES).map((d) => ({ ...d, kind: "squeeze" }));

const events = [];
for (const d of [...crashDays, ...squeezeDays]) {
  const mins = await range("1m", d.t - DAY / 2, d.t + DAY + DAY / 2, MIN);
  const inDay = mins.filter((m) => m.t >= d.t && m.t < d.t + DAY);
  const ext = d.kind === "crash" ? inDay.reduce((a, b) => (b.l < a.l ? b : a)) : inDay.reduce((a, b) => (b.h > a.h ? b : a));
  const at = mins.indexOf(ext);
  const w = mins.slice(Math.max(0, at - HALF), at + HALF + 1);
  const r2 = (x) => Math.round(x * 100) / 100;
  events.push({
    id: new Date(d.t).toISOString().slice(0, 10) + (d.kind === "squeeze" ? "-sq" : ""),
    date: new Date(d.t).toISOString().slice(0, 10),
    kind: d.kind,
    dayMovePct: r2((d.kind === "crash" ? (d.l - d.o) / d.o : (d.h - d.o) / d.o) * 100),
    t0: w[0].t,
    o: w.map((m) => r2(m.o)),
    h: w.map((m) => r2(m.h)),
    l: w.map((m) => r2(m.l)),
    c: w.map((m) => r2(m.c)),
  });
  console.log(d.kind, events.at(-1).id, events.at(-1).dayMovePct + "%", w.length, "minutes");
}
events.sort((a, b) => b.t0 - a.t0);
writeFileSync(
  new URL("../public/atlas/sol.json", import.meta.url),
  JSON.stringify({
    source: "Binance SOL/USDT 1-minute candles (data-api.binance.vision)",
    fetchedAt: new Date().toISOString(),
    windowMinutes: HALF * 2,
    events,
  })
);
console.log("wrote", events.length, "events");
