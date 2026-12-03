# Wickless — Soft-Liquidation "Zero-Wick" Perpetuals on Solana

> **Perpetuals without liquidation cliffs.** Continuous LLAMMA-inspired protection bands `[P_low, P_high]` on Solana.

Instead of getting 100% wiped out on a 3-second flash wick (plus 5–10% liquidation penalties), **Wickless** replaces the single liquidation price with a smooth, on-chain exposure ramp:

$$w(P) = \text{clamp}\!\left(\frac{P - P_{\text{low}}}{P_{\text{high}} - P_{\text{low}}},\; 0,\; 1\right)$$

- **On a dip through `[P_low, P_high]`:** `rebalance_band` smoothly scales leverage down into safe USDC.
- **On a flash-wick bounce:** `rebalance_band` scales exposure **back up** so the position survives and rides the recovery.
- **On a true crash past `P_low`:** exposure reaches `0%` before equity hits zero. At open, `worst_loss <= 92% collateral` is enforced; after losses, re-entry size is capped so the worst case through the band stays within 92% of *current* equity.

## Program

`wickless`: `AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH`

| Instruction | Who | What |
| --- | --- | --- |
| `initialize_market` | authority | Creates a perp market (`SOL-PERP`, `BTC-PERP`, `JUP-PERP`), its USDC vault and mark price, seeded with LP collateral. |
| `initialize_lp_pool` | authority | Creates the market's LP share ledger and credits the authority 1:1 for the seed collateral. |
| `deposit_lp` | anyone | Adds USDC to the vault and mints LP shares at NAV (`total_lp_collateral / total_shares`). |
| `withdraw_lp` | LP | Burns shares for their pro-rata USDC, as long as **20% of open notional** stays in the vault. |
| `update_oracle_price` | authority | Sets the mark price. |
| `open_band_position` | trader | Checks the band solvency invariant and opens a protected long or short. |
| `rebalance_band` | anyone (keeper) | Settles mark-to-market PnL and resizes exposure along the band; records wick saves. |
| `close_position` | trader | Settles PnL, pays equity out of the vault and keeps the payout on the closed account. |

LPs are the counterparty to net trader PnL: trader losses and the rebalancing spread flow to the vault when positions settle, and trader profits are paid from it.

## Quick start (localnet)

Requires the Solana CLI (2.1+), Anchor 0.31.1 and Node 20+.

```bash
npm install && npm --prefix app install

# 1. Start a validator with the program preloaded (upgradeable by your default keypair).
#    Leave it running in its own terminal.
npm run localnet                     # or RPC_PORT=8999 npm run localnet next to another validator

# 2. Run the web app (defaults to http://localhost:3010)
npm run dev                          # or APP_PORT=3020 npm run dev
```

Open `/app`. The first request seeds a test USDC mint, the three markets, their LP pools and a demo account with a starter position. If your validator isn't on `127.0.0.1:8899`, copy `app/.env.example` to `app/.env.local` and set both URLs.

### Trading modes

- **Demo mode (no wallet):** trades and LP actions are signed by a server-held localnet key in `.wickless-keys/` (gitignored).
- **Wallet mode:** connect Phantom or Solflare (pointed at localnet). The API builds and simulates each transaction, your wallet signs it, and `/api/submit` relays it; the relay only accepts Wickless instructions. Use the header's **+$5k** faucet to get test USDC (and SOL when low).

Oracle shocks and keeper cranks are server roles in both modes: a shock moves the mark for every trader, then rebalances every open position on that market.

## Tests

```bash
npm run test:rust     # band weights, solvency, wick survival, re-leverage cap, LP share math
npm run test:anchor   # on-chain: flash wick + bounce, short squeeze, LP deposit/withdraw/reserve
```

`test:anchor` targets `http://127.0.0.1:8899` with `~/.config/solana/id.json` unless `ANCHOR_PROVIDER_URL` / `ANCHOR_WALLET` are set. It creates its own throwaway market, so it doesn't disturb the app's markets.

## Changing the program

```bash
npm run deploy:localnet   # anchor build → upgrade on the local validator → sync IDL into app/src/idl
```

The script only deploys to `127.0.0.1`/`localhost` URLs, regardless of your Solana CLI's default cluster. Run `npm run sync-idl` after a plain `anchor build`.

## Layout

```
programs/wickless/   Anchor program (instructions/, math.rs, state.rs)
tests/               Anchor integration tests
app/                 Next.js app: landing page, /app terminal, LP vault, wick replay, API routes
scripts/             localnet bootstrap, localnet deploy, IDL sync
```
