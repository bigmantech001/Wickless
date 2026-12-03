import type { NextRequest } from "next/server";
import { parsePositive, parseSymbol, parseWallet, readJson, respond } from "../../../lib/api";
import { RequestError } from "../../../lib/errors";
import { depositLp, withdrawLp } from "../../../lib/solana-server";

export const dynamic = "force-dynamic";

/**
 * POST /api/lp
 *   { action: "deposit", symbol, amountUsdc, wallet? }
 *   { action: "withdraw", symbol, amountUsdc | all: true, wallet? }
 */
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  return respond(async () => {
    const wallet = parseWallet(body.wallet);
    const symbol = parseSymbol(body.symbol);
    if (body.action === "deposit") {
      return depositLp({
        wallet,
        symbol,
        amountUsdc: parsePositive(body.amountUsdc, "amountUsdc", 10_000_000),
      });
    }
    if (body.action === "withdraw") {
      if (body.all === true) return withdrawLp({ wallet, symbol, all: true });
      return withdrawLp({
        wallet,
        symbol,
        amountUsdc: parsePositive(body.amountUsdc, "amountUsdc", 10_000_000),
      });
    }
    throw new RequestError('action must be "deposit" or "withdraw"');
  });
}
