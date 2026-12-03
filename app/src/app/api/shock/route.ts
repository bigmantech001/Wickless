import type { NextRequest } from "next/server";
import { parsePositive, parseSymbol, readJson, respond } from "../../../lib/api";
import { shockPriceAndRebalanceAll } from "../../../lib/solana-server";

export const dynamic = "force-dynamic";

/** POST /api/shock { symbol, newPrice } — oracle update followed by a keeper rebalance of every open position. */
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  return respond(() =>
    shockPriceAndRebalanceAll({
      symbol: parseSymbol(body.symbol),
      newPrice: parsePositive(body.newPrice, "newPrice"),
    })
  );
}
