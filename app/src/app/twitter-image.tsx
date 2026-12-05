import { ImageResponse } from "next/og";
import { shareCard } from "../lib/og";

export const alt = "Wickless: same wick, different ending. Perpetuals on Solana without a liquidation cliff.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const { node, fonts } = await shareCard();
  return new ImageResponse(node, { ...size, fonts });
}
