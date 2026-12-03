import type { NextRequest } from "next/server";
import { readJson, respond } from "../../../lib/api";
import { RequestError } from "../../../lib/errors";
import { runOnChainWickReplay, type ReplayPresetId } from "../../../lib/solana-server";

export const dynamic = "force-dynamic";

const PRESETS: readonly ReplayPresetId[] = ["flash_wick", "black_swan", "short_squeeze"];

/** POST /api/replay { presetId } — runs a scripted wick on the isolated WICK-DEMO market. */
export async function POST(req: NextRequest) {
  const body = await readJson(req);
  return respond(() => {
    const presetId = body.presetId ?? "flash_wick";
    if (!PRESETS.includes(presetId as ReplayPresetId)) {
      throw new RequestError(`presetId must be one of ${PRESETS.join(", ")}`);
    }
    return runOnChainWickReplay(presetId as ReplayPresetId);
  });
}
