import type { NextRequest } from "next/server";
import { readJson, respond } from "../../../lib/api";
import { RequestError } from "../../../lib/errors";
import { submitSignedTransaction } from "../../../lib/solana-server";

export const dynamic = "force-dynamic";

/** POST /api/submit { transaction } — lands a Wickless transaction signed by the browser wallet. */
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  return respond(() => {
    if (typeof body.transaction !== "string" || body.transaction.length === 0) {
      throw new RequestError("transaction must be a base64 string");
    }
    return submitSignedTransaction(body.transaction);
  });
}
