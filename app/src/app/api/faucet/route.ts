import type { NextRequest } from "next/server";
import { parseOptionalPositive, parseWallet, readJson, respond } from "../../../lib/api";
import { fundAccount } from "../../../lib/solana-server";

export const dynamic = "force-dynamic";

/** POST /api/faucet { wallet?, amountUsdc? } — test USDC (plus SOL when low) for the demo trader or a wallet. */
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  return respond(() =>
    fundAccount({
      wallet: parseWallet(body.wallet),
      amountUsdc: parseOptionalPositive(body.amountUsdc, "amountUsdc", 5_000, 50_000),
    })
  );
}
