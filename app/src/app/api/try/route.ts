import { NextResponse, type NextRequest } from "next/server";
import { parseBoolean, parsePositive, parseSymbol, readJson, respond } from "../../../lib/api";
import { RequestError } from "../../../lib/errors";
import { runOnNetwork } from "../../../lib/network";
import { TRY_LEVERAGES, tryOpen } from "../../../lib/solana-server";

export const dynamic = "force-dynamic";

/*
 * The landing-page quick trade spends the shared demo account's SOL, so it is rate limited:
 * one open per visitor every 20 s, and 30 per minute across everyone. Counters live in memory,
 * per server instance, which is enough to stop a script from draining the account.
 */
const PER_VISITOR_MS = 20_000;
const GLOBAL_PER_MINUTE = 30;
const lastByVisitor = new Map<string, number>();
let recent: number[] = [];

function visitorOf(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

function limited(req: NextRequest): number {
  const now = Date.now();
  const visitor = visitorOf(req);
  const wait = (lastByVisitor.get(visitor) ?? 0) + PER_VISITOR_MS - now;
  if (wait > 0) return wait;
  recent = recent.filter((t) => now - t < 60_000);
  if (recent.length >= GLOBAL_PER_MINUTE) return 60_000 - (now - recent[0]);
  if (lastByVisitor.size > 5_000) lastByVisitor.clear();
  lastByVisitor.set(visitor, now);
  recent.push(now);
  return 0;
}

/** POST /api/try { symbol, isLong, leverage } — opens a $100 band position from the demo account. */
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  let input: { symbol: string; isLong: boolean; leverage: number };
  try {
    input = {
      symbol: parseSymbol(body.symbol),
      isLong: parseBoolean(body.isLong, "isLong"),
      leverage: parsePositive(body.leverage, "leverage", 100),
    };
    if (!TRY_LEVERAGES.includes(input.leverage as (typeof TRY_LEVERAGES)[number])) {
      throw new RequestError(`leverage must be one of ${TRY_LEVERAGES.join(", ")}`);
    }
  } catch (err) {
    return respond(() => Promise.reject(err));
  }
  // Only well-formed requests count against the limit.
  const wait = limited(req);
  if (wait > 0) {
    const secs = Math.ceil(wait / 1000);
    return NextResponse.json(
      { ok: false, error: `Quick trades are rate limited. Try again in ${secs}s, or open the full app.`, retryAfter: secs },
      { status: 429, headers: { "Retry-After": String(secs) } }
    );
  }
  // The quick trade is a demo-account feature: always the default network, whatever the visitor chose.
  return respond(() => runOnNetwork("default", () => tryOpen(input)));
}
