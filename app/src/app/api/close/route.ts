import type { NextRequest } from "next/server";
import { parseInteger, parseSymbol, parseWallet, readJson, respond } from "../../../lib/api";
import { closePosition } from "../../../lib/solana-server";

export const dynamic = "force-dynamic";

/** POST /api/close — settles a position (demo signer) or returns it unsigned for `wallet`. */
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  return respond(() =>
    closePosition({
      wallet: parseWallet(body.wallet),
      symbol: parseSymbol(body.symbol),
      positionId: parseInteger(body.positionId, "positionId"),
    })
  );
}
