import type { NextRequest } from "next/server";
import { parseOptionalPositive, parsePositive, parseSymbol, parseWallet, readJson, respond } from "../../../lib/api";
import { RequestError } from "../../../lib/errors";
import { depositLp, withdrawLp } from "../../../lib/solana-server";

export const dynamic = "force-dynamic";

/**
 * POST /api/lp
 *   { action: "deposit", symbol, amountUsdc, wallet?, slippageBps? }
 *   { action: "withdraw", symbol, amountUsdc | all: true, wallet?, slippageBps? }
 */
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  return respond(async () => {
    const wallet = parseWallet(body.wallet);
    const symbol = parseSymbol(body.symbol);
    const slippageBps = parseOptionalPositive(body.slippageBps, "slippageBps", 50, 500);
    if (body.action === "deposit") {
      return depositLp({ wallet, symbol, slippageBps, amountUsdc: parsePositive(body.amountUsdc, "amountUsdc", 10_000_000) });
    }
    if (body.action === "withdraw") {
      if (body.all === true) return withdrawLp({ wallet, symbol, slippageBps, all: true });
      return withdrawLp({ wallet, symbol, slippageBps, amountUsdc: parsePositive(body.amountUsdc, "amountUsdc", 10_000_000) });
    }
    throw new RequestError('action must be "deposit" or "withdraw"');
  });
}
