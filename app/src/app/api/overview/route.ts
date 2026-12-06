import { NextResponse, type NextRequest } from "next/server";
import { parseWallet } from "../../../lib/api";
import { RequestError } from "../../../lib/errors";
import { networkFromRequest, runOnNetwork } from "../../../lib/network";
import { getOverview } from "../../../lib/solana-server";

export const dynamic = "force-dynamic";

/**
 * GET /api/overview?wallet=<pubkey>&net=<default|mainnet> — markets plus the wallet's (or demo
 * trader's) positions, on the network named by `net`, else the visitor's cookie.
 */
export async function GET(req: NextRequest) {
  try {
    const wallet = parseWallet(req.nextUrl.searchParams.get("wallet"));
    return NextResponse.json(await runOnNetwork(networkFromRequest(req), () => getOverview(wallet)));
  } catch (err) {
    const message = err instanceof RequestError ? err.message : "Failed to load overview";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
