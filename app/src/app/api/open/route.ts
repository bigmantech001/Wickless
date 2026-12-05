import type { NextRequest } from "next/server";
import {
  parseBoolean,
  parseOptionalPositive,
  parsePositive,
  parseSymbol,
  parseWallet,
  readJson,
  respond,
} from "../../../lib/api";
import { openPosition } from "../../../lib/solana-server";

export const dynamic = "force-dynamic";

/** POST /api/open — opens a band position (demo signer) or returns it unsigned for `wallet`. */
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  return respond(() =>
    openPosition({
      wallet: parseWallet(body.wallet),
      symbol: parseSymbol(body.symbol),
      collateralUsdc: parsePositive(body.collateralUsdc, "collateralUsdc", 1_000_000),
      leverage: parsePositive(body.leverage, "leverage", 100),
      isLong: parseBoolean(body.isLong, "isLong"),
      bandLow: parsePositive(body.bandLow, "bandLow"),
      bandHigh: parsePositive(body.bandHigh, "bandHigh"),
      slippageBps: parseOptionalPositive(body.slippageBps, "slippageBps", 50, 500),
    })
  );
}
