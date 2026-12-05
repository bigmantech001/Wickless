import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const PAIRS: Record<string, string> = { "SOL-PERP": "SOLUSDT", "BTC-PERP": "BTCUSDT", "JUP-PERP": "JUPUSDT" };
const INTERVALS = new Set(["1m", "5m", "15m", "1h", "4h", "1d"]);

/** GET /api/candles?symbol=SOL-PERP&interval=15m: reference market candles (Binance public data), cached briefly. */
export async function GET(req: NextRequest) {
  const symbol = req.nextUrl.searchParams.get("symbol") ?? "SOL-PERP";
  const interval = req.nextUrl.searchParams.get("interval") ?? "15m";
  const pair = PAIRS[symbol];
  if (!pair || !INTERVALS.has(interval)) return NextResponse.json({ error: "Unknown symbol or interval" }, { status: 400 });
  try {
    const res = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${pair}&interval=${interval}&limit=300`, {
      next: { revalidate: 15 },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = (await res.json()) as [number, string, string, string, string][];
    return NextResponse.json({
      source: `Binance ${pair.replace("USDT", "/USDT")}`,
      candles: rows.map((k) => ({ time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4] })),
    });
  } catch (e) {
    return NextResponse.json({ error: `Market data unavailable (${(e as Error).message})` }, { status: 502 });
  }
}
