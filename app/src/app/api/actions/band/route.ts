import type { NextRequest } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { actionHeaders, actionJson } from "../../../../lib/actions";
import { computeSmartBand } from "../../../../lib/band-math";
import { describeError } from "../../../../lib/errors";
import { currentCluster, buildFaucetTransaction, getMarketPrice, getOverview, openPosition } from "../../../../lib/solana-server";

export const dynamic = "force-dynamic";

const MARKET = "SOL-PERP";
const FAUCET_USDC = 1_000;

/**
 * Solana Action: open a SOL band position from any Blink client.
 * GET  -> the card (title, image, buttons). POST { account } -> an unsigned transaction.
 */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  let faucet = false;
  let mark: number | null = null;
  try {
    const overview = await getOverview();
    faucet = overview.features.faucet;
    mark = overview.markets.find((m) => m.symbol === MARKET)?.markPrice ?? null;
  } catch {
    // The card still renders; POST reports the problem.
  }
  const href = (q: string) => `${origin}/api/actions/band?${q}`;
  const tight = mark ? `band $${(mark * 0.96).toFixed(2)}–$${(mark * 0.98).toFixed(2)}` : "band 2–4% below entry";
  return actionJson(currentCluster(), {
    type: "action",
    icon: `${origin}/api/actions/band/icon`,
    title: "Wickless · survive the wick",
    description:
      "Long SOL with a price band instead of a liquidation price. If a wick reaches the band the position shrinks step by step; if price comes back it grows back to full size." +
      (currentCluster() === "mainnet-beta" ? "" : ` Runs on Solana ${currentCluster()} with test USDC.`) +
      (mark ? ` SOL-PERP mark $${mark.toFixed(2)}.` : ""),
    label: "Open band",
    links: {
      actions: [
        ...(faucet ? [{ type: "transaction", label: `Get ${FAUCET_USDC.toLocaleString("en-US")} test USDC`, href: href("kind=faucet") }] : []),
        { type: "transaction", label: `5x long · $100 · ${tight}`, href: href("kind=open&lev=5&near=2&far=4&amount=100") },
        {
          type: "transaction",
          label: "Open long",
          href: href("kind=open&lev={leverage}&amount={amount}"),
          parameters: [
            { type: "number", name: "amount", label: "Collateral (USDC)", required: true, min: 1, max: 5000 },
            { type: "number", name: "leverage", label: "Leverage (1–10x, band set for you)", required: true, min: 1, max: 10 },
          ],
        },
      ],
    },
  });
}

export async function POST(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  try {
    const body = (await req.json().catch(() => ({}))) as { account?: string };
    let account: PublicKey;
    try {
      account = new PublicKey(body.account ?? "");
    } catch {
      return actionJson(currentCluster(), { message: "Missing or invalid account" }, 400);
    }

    if (q.get("kind") === "faucet") {
      const transaction = await buildFaucetTransaction(account, FAUCET_USDC);
      return actionJson(currentCluster(), { type: "transaction", transaction, message: `${FAUCET_USDC.toLocaleString("en-US")} test USDC minted to your wallet.` });
    }

    const leverage = Number(q.get("lev"));
    const amount = Number(q.get("amount"));
    if (!(leverage >= 1 && leverage <= 10)) return actionJson(currentCluster(), { message: "Leverage must be between 1x and 10x" }, 400);
    if (!(amount >= 1 && amount <= 5000)) return actionJson(currentCluster(), { message: "Collateral must be between $1 and $5,000" }, 400);

    const price = await getMarketPrice(MARKET);
    const near = Number(q.get("near"));
    const far = Number(q.get("far"));
    const band =
      near > 0 && far > near
        ? { bandLow: Number((price * (1 - far / 100)).toFixed(4)), bandHigh: Number((price * (1 - near / 100)).toFixed(4)) }
        : computeSmartBand(price, true, leverage);

    const result = await openPosition({ wallet: account, symbol: MARKET, collateralUsdc: amount, leverage, isLong: true, ...band, slippageBps: 100 });
    if (!result.transaction) return actionJson(currentCluster(), { message: "Could not build a wallet transaction" }, 500);
    return actionJson(currentCluster(), {
      type: "transaction",
      transaction: result.transaction,
      message: `Long SOL ${leverage}x with a band at $${band.bandLow.toFixed(2)}–$${band.bandHigh.toFixed(2)}. Below the band you're flat, not liquidated.`,
    });
  } catch (e) {
    return actionJson(currentCluster(), { message: describeError(e) }, 400);
  }
}

export function OPTIONS() {
  return new Response(null, { headers: actionHeaders(currentCluster()) });
}
