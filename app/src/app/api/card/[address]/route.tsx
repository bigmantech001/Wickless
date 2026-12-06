import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { findPositionCard } from "../../../../lib/solana-server";
import { CARD_H, CARD_W, tradeCardImage } from "../../../../lib/trade-card";

export const dynamic = "force-dynamic";

/** GET /api/card/:address — 1200×630 PnL card for a band position, read from chain. */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/card/[address]">) {
  const { address } = await ctx.params;
  const card = await findPositionCard(address);
  if (!card) return new Response("Position not found", { status: 404 });
  const { node, fonts } = await tradeCardImage(card);
  const download = req.nextUrl.searchParams.has("download");
  return new ImageResponse(node, {
    width: CARD_W,
    height: CARD_H,
    fonts,
    headers: {
      // A closed position never changes; an open one does.
      "Cache-Control": card.position.isOpen ? "public, max-age=15" : "public, max-age=86400, immutable",
      ...(download ? { "Content-Disposition": `attachment; filename="wickless-${card.position.symbol}-${card.position.positionId}.png"` } : {}),
    },
  });
}
