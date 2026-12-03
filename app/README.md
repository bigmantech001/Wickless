# Wickless web app

Next.js app for the Wickless protocol: landing page (`/`) and the trading app (`/app`) with three tabs — **Band Terminal**, **LP Vault** and **Flash-Wick Replay** (`/app?tab=terminal|lp|replay`, `&symbol=SOL-PERP`).

See the [root README](../README.md) for setup. From this folder: `npm run dev -- -p 3010`.

## Environment

| Variable | Default | Used by |
| --- | --- | --- |
| `SOLANA_RPC_URL` | `http://127.0.0.1:8899` | API routes |
| `NEXT_PUBLIC_SOLANA_RPC` | `http://127.0.0.1:8899` | wallet adapter in the browser |

## API

All `POST` routes take JSON and return `{ ok: true, ... }` or `{ ok: false, error }`.

| Route | Body | Notes |
| --- | --- | --- |
| `GET /api/overview?wallet=` | — | Markets, LP pool stats, and the wallet's (or demo trader's) positions and LP positions. |
| `POST /api/open` | `symbol, collateralUsdc, leverage, isLong, bandLow, bandHigh, wallet?` | |
| `POST /api/close` | `symbol, positionId, wallet?` | |
| `POST /api/lp` | `action: "deposit" \| "withdraw", symbol, amountUsdc \| all: true, wallet?` | |
| `POST /api/submit` | `transaction` (base64, wallet-signed) | Relays Wickless-only transactions. |
| `POST /api/faucet` | `amountUsdc? (≤ 50,000), wallet?` | Test USDC, plus SOL when below 1 SOL. |
| `POST /api/shock` | `symbol, newPrice` | Oracle update + keeper rebalance of every open position. |
| `POST /api/replay` | `presetId: flash_wick \| black_swan \| short_squeeze` | Scripted wick on the isolated `WICK-DEMO` market. |

Trade and LP routes simulate first. Without `wallet` they are signed by the demo key and return `signature`; with `wallet` they return an unsigned `transaction` for the wallet to sign and send to `/api/submit` (see `src/components/useWicklessActions.ts`).

Server code lives in `src/lib/solana-server.ts`; input parsing in `src/lib/api.ts`.
