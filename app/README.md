# Wickless web app

Next.js app for the Wickless protocol. It has two parts:

- **Landing page** (`/`).
- **Trading app** (`/app`), with three tabs: **Trade**, **Liquidity** and **Wick replay**. The URL is `/app?tab=trade|liquidity|replay&market=SOL-PERP`. Wick replay only appears on demo deployments that have a test oracle.

See the [root README](../README.md) for setup and operations. From this folder: `npm run dev -- -p 3010`.

## Environment

Copy `.env.example` to `.env.local`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `SOLANA_RPC_URL` | `http://127.0.0.1:8899` | RPC for the API routes |
| `NEXT_PUBLIC_SOLANA_RPC` | `http://127.0.0.1:8899` | RPC for the wallet adapter in the browser |
| `WICKLESS_CLUSTER` | inferred from `SOLANA_RPC_URL` | `localnet`, `devnet` or `mainnet-beta` |
| `WICKLESS_ADMIN_KEYPAIR` | `.wickless-keys/authority.json` on localnet | Admin and test-USDC mint key for demos. Ignored on mainnet. |
| `WICKLESS_DEMO_KEYPAIR` | `.wickless-keys/trader.json` on localnet | Shared demo trader. Ignored on mainnet. |
| `WICKLESS_PRIORITY_FEE_MICROLAMPORTS` | 20000 on mainnet, else 0 | Compute-unit price on built transactions |

## API

All `POST` routes take JSON and return either `{ ok: true, ... }` or `{ ok: false, error }`.

| Route | Body | Notes |
| --- | --- | --- |
| `GET /api/overview?wallet=` | — | Cluster, features, markets with pool stats, and the account's positions and LP positions. |
| `POST /api/open` | `symbol, collateralUsdc, leverage, isLong, bandLow, bandHigh, slippageBps?, wallet?` | Sets an on-chain `price_limit` from the slippage (default 0.5%). |
| `POST /api/close` | `symbol, positionId, wallet?` | |
| `POST /api/lp` | `action: "deposit" \| "withdraw", symbol, amountUsdc \| all: true, slippageBps?, wallet?` | Sets `min_shares_out` / `min_amount_out`. |
| `POST /api/submit` | `transaction` (base64, wallet-signed) | Relays transactions that only call Wickless, associated-token or compute-budget instructions. |
| `POST /api/faucet` | `amountUsdc? (≤ 50,000), wallet?` | Test USDC, plus SOL when below 1 SOL. Only when the server key is the mint authority. |
| `POST /api/shock` | `symbol, newPrice` | Manual markets only: oracle update, then a keeper pass over every open position. |
| `POST /api/replay` | `presetId: flash_wick \| black_swan \| short_squeeze` | Scripted wick on the isolated `WICK-DEMO` market. |

Trade and LP routes simulate before doing anything. Without `wallet`, the demo key signs them and they return a `signature`; this mode doesn't exist on mainnet. With `wallet`, they return an unsigned `transaction`; the wallet signs it and sends it to `/api/submit` (see `src/components/useWicklessActions.ts`). For Pyth markets, every transaction starts with `sync_price`.

## Code map

| Path | Contents |
| --- | --- |
| `src/lib/solana-server.ts` | Server: cluster detection, keys, read model, transaction building |
| `src/lib/market-specs.ts` | Market parameters per cluster, shared with the admin CLI |
| `src/lib/band-math.ts` | Client mirrors of the program's math, plus formatting |
| `src/components/ui.tsx` | Design primitives |
| `src/app/globals.css` | Design tokens. Amber is only for the band; green and red are only for gains, losses and sides. |
| `src/components/TradeView.tsx`, `LiquidityView.tsx`, `ReplayView.tsx` | The three tabs, inside the `WicklessApp.tsx` shell |
| `src/components/LandingPage.tsx`, `landing/` | Landing page |
