# Wickless

**Perpetual futures on Solana where a price band you choose replaces the liquidation price.**

A standard perp holds full size until the liquidation price, then closes the position and keeps the remaining margin. One wick is enough, and the bounce happens without you. A Wickless position carries a band `[P_low, P_high]` instead. As the oracle price moves into the band, the position shrinks along a straight ramp and the loss so far is settled in USDC. If price comes back, the same ramp adds the size back.

```
Same path, 5x long, $200 collateral, price $200 → $166 → $196

Standard perp   liquidated at $170      $0.00 back
Wickless        band $164–$180          $150.79 back   (9 on-chain transactions)
```

> **Status: live on Solana devnet, unaudited.** The program runs on devnet with test USDC and live Pyth prices. It has guarded-launch controls (per-market caps, pause, bounded parameters, oracle checks), but it has not been audited and is not on mainnet. See [Known limitations](#known-limitations).

You trade from your own wallet: Solflare and Phantom connect in the app, and the Telegram bot [@WicklessTradeBot](https://t.me/WicklessTradeBot) builds a ticket that you sign in Solflare or Phantom on your phone.

## Contents

- [Live deployment](#live-deployment)
- [How a band works](#how-a-band-works)
- [What is in this repository](#what-is-in-this-repository)
- [Evidence](#evidence)
- [Architecture](#architecture)
- [Protocol design](#protocol-design)
- [Program reference](#program-reference)
- [Quick start (localnet)](#quick-start-localnet)
- [Configuration](#configuration)
- [HTTP API](#http-api)
- [AI agents (MCP server)](#ai-agents-mcp-server)
- [Telegram bot and mini app](#telegram-bot-and-mini-app)
- [Operating a deployment](#operating-a-deployment)
- [Deploying to devnet](#deploying-to-devnet)
- [Mainnet runbook](#mainnet-runbook)
- [Tests](#tests)
- [Known limitations](#known-limitations)
- [Security](#security)
- [License](#license)

## Live deployment

| | |
| --- | --- |
| Network | Solana devnet, since 2026-12-06 |
| Program id | [`AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH`](https://explorer.solana.com/address/AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH?cluster=devnet) |
| Markets | `SOL-PERP` (15x max) and `BTC-PERP` (20x max), each seeded with 100,000 test USDC of LP capital |
| Prices | Pyth sponsored push feeds (`PriceUpdateV2`), fully verified updates only |
| Collateral | Test USDC, mint `2WmEDaY9Bs3DSdGnGhMeEC9gqvSmK1ckBYhJ7hNJ9PY1` (6 decimals, minted by the app's faucet) |
| Upgrade authority and admin | `9WsviqHUMftkVGQ68qE3YThKdkCFbqew2xmjMaYGaRbe` (one key on devnet) |
| Telegram | [@WicklessTradeBot](https://t.me/WicklessTradeBot), always on: tickets signed in Solflare or Phantom, band alerts, the app as a mini app ([details](#telegram-bot-and-mini-app)) |
| AI agents | MCP server in `agent/` for Claude, Cursor and other assistants, a person approving every trade ([details](#ai-agents-mcp-server)) |
| Build | `manual-oracle` feature on, so the wick replay can drive its own isolated test market; `config.manual_oracle_enabled` is `true` on chain |

`JUP-PERP` is in the devnet spec but is not created: its sponsored feed on devnet goes minutes stale, and pushing fresh updates needs a Hermes API key. The web app is live at [getwickless.vercel.app](https://getwickless.vercel.app) and can also be run locally against devnet or localnet as described below.

## How a band works

For a long (a short mirrors it):

```
w(P) = clamp((P - P_low) / (P_high - P_low), 0, 1)        active size = w(P) × full size
```

- **Above the band** the position is at full size, like any perp.
- **Inside the band** it holds `w(P)` of its full size. Each rebalance settles the PnL since the last mark, then resizes.
- **Below the band** it is flat. What is left of the collateral stays in the position; nothing is seized.
- **If price returns**, the ramp re-levers the position. A position that lost money is not re-levered past what its remaining equity supports.

The program refuses bands where running price continuously through the whole band would cost more than 92% of collateral, fees included, and bands narrower than 0.5% of the entry price.

## What is in this repository

| Part | Where | What it does |
| --- | --- | --- |
| On-chain program | `programs/wickless/` | Anchor program: 13 instructions, 4 account types, 31 custom errors |
| Web app | `app/` | Next.js app: landing page, trading terminal, Wick Atlas, Blink, in-app manual |
| Agent server | `agent/` | MCP server: an AI assistant reads markets, sizes a band and opens or closes positions, with a person approving every trade |
| Telegram bot | `telegram/` | [@WicklessTradeBot](https://t.me/WicklessTradeBot): prices, suggested bands, tickets signed in Solflare, band alerts; opens the app as a Telegram mini app |
| Keeper | `scripts/keeper.ts` | Bot that syncs prices, rebalances bands and settles empty positions |
| Admin CLI | `scripts/admin.ts` | Config, market creation, pause, parameter updates, status |
| Tests | `programs/wickless/src`, `tests/` | 13 Rust unit tests and 8 on-chain integration tests |

### App surfaces

| Route | Purpose |
| --- | --- |
| `/` | Landing page. The hero has a **one-click trade ticket**: pick a market, a side and 3x, 5x or 10x, and it opens a real $100 test-USDC band position on chain from a shared demo account, no wallet needed |
| `/app` | Terminal: **Trade** (chart, order ticket with a band preview, positions, history), **Liquidity** (deposit and withdraw LP capital), **Replay** (scripted wicks run on chain) |
| `/atlas` | **Wick Atlas**: band positions against a standard perp on SOL's 14 most violent days since 2023, on real 1-minute candles |
| `/blink` | **Solana Action**: open a SOL band position from a link in a Blink-aware wallet or client |
| `/t/<position>` | **Share page** for one position, with a PnL card and Open Graph / X preview metadata |
| `/docs` | Nine-chapter manual: mechanism, trading, liquidity and keepers, evidence, API, program reference, running it, limits |

**Trade cards.** Closing a position opens a share sheet with a 1200×630 PnL card (share on X, copy link, download PNG). The card is drawn at request time from the position account on chain, so a shared card cannot be faked by editing a link.

**Prefilled tickets.** `/app?tab=trade&market=SOL-PERP&side=short&collateral=75&leverage=4&bandLow=67.74&bandHigh=74.9` opens the order ticket filled in. The agent server uses these links so a person can check a trade and sign it in their own wallet.

**Signing.** With a wallet connected (Phantom, Solflare and other wallet-adapter wallets), the app builds each transaction, the wallet signs it, and the server relays it. Opened as a Telegram mini app, where no wallet can connect, the app hands the ticket to the Solflare app to sign. Without one, on devnet and localnet, a server-held demo account signs. On mainnet the server loads no keys at all.

## Evidence

### On-chain replay

The Replay tab opens a position on an isolated test-oracle market, walks the price along a scripted path, and runs a keeper rebalance at every step. Every step is one real transaction that sets the test price and rebalances together, so simultaneous replays cannot affect each other. The standard perp beside it is computed in JavaScript with a 5% maintenance margin; only the Wickless position is on chain.

| Scenario ($200 collateral, 5x, $200 entry) | Wickless payout | Standard perp | Transactions |
| --- | --- | --- | --- |
| −17% flash wick and recovery, long | $150.79 | $0 (liquidated) | 9 |
| −26% crash without recovery, long | $36.99 | $0 (liquidated) | 7 |
| +14% squeeze and fade, short | $214.04 | $250.00 | 8 |

The third row is deliberate: when the standard perp is never liquidated, it does better, because the band gave up size during the squeeze and paid rebalance fees. A band is insurance against the wick, and it has a cost.

### Wick Atlas

The Atlas models band positions against a standard perp on SOL's ten largest one-day crashes and four largest squeezes since 2023 (at least ten days apart), using Binance 1-minute candles, including October 10, 2025.

| Preset | Standard perp liquidated | Wickless finished ahead | Avg. collateral kept: standard | Avg. collateral kept: Wickless |
| --- | --- | --- | --- | --- |
| Tight band, 5x, 2–4% | 11 / 14 | 11 / 14 | 16.5% | 63.9% |
| Deep band, 5x, 10–18% | 11 / 14 | 4 / 14 | 16.5% | 24.2% |
| Low leverage, 3x, 15–30% | 0 / 14 | 0 / 14 | 66.4% | 61.5% |

The Atlas is a model in the browser, not the program: it does not include funding, slippage, or the program's cap on re-levering after losses. The band's placement matters as much as its existence, and at low leverage a standard perp is not liquidated either.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Landing · Terminal · Atlas · Docs]
    W[Wallet adapter]
  end
  subgraph "Next.js server (app/)"
    API[API routes<br/>build · simulate · relay]
    DEMO[(Demo and admin keys<br/>devnet and localnet only)]
  end
  subgraph Solana
    P[Wickless program]
    V[(USDC vault per market)]
    PY[Pyth price feeds]
  end
  K[Keeper bot<br/>scripts/keeper.ts]
  H[Pyth Hermes]

  UI -->|JSON| API
  API -->|unsigned tx| W
  W -->|signed tx| API
  DEMO -.signs when no wallet.-> API
  API -->|RPC| P
  K -->|sync_price · rebalance_band · settle| P
  K -.price updates.-> H
  P --- V
  P -->|reads| PY
```

- **The program holds all funds and enforces every rule.** The server never custodies user funds; it builds transactions and relays signed ones, and its relay only accepts transactions that call Wickless, the associated-token program or the compute-budget program.
- **Keepers are permissionless.** Anyone can call `rebalance_band` and `settle_empty_position`. They are paid nothing; the position pays a rebalance fee to LPs.
- **Stack.** Anchor 0.31.1 · Rust · Next.js 16.5 · React 19 · Tailwind CSS 4 · `@solana/web3.js` 1.x · wallet-adapter · lightweight-charts 5.3 · Pyth Solana Receiver.

### Repository layout

```
programs/wickless/src/
  lib.rs              instruction entry points
  instructions/       one file per instruction
  math.rs             band weights, solvency, fees, LP value and shares, reserve
  oracle.rs           Pyth PriceUpdateV2 parsing and checks
  state.rs            accounts and events
  constants.rs        bounds and limits
  errors.rs           31 custom errors (6000–6030)
tests/wickless.ts     on-chain integration tests
scripts/
  localnet.sh         validator with the program preloaded
  deploy-localnet.sh  rebuild and upgrade the local validator
  deploy-mainnet.sh   guarded mainnet deploy
  admin.ts            admin CLI
  keeper.ts           keeper bot
  lib/common.ts       shared RPC, PDA and Pyth helpers
agent/server.mjs      MCP server for AI assistants (see agent/README.md)
telegram/bot.mjs      Telegram bot (@WicklessTradeBot)
app/src/
  app/                pages and API routes
  components/         terminal, landing page, charts, Atlas, docs
  lib/                solana-server.ts, market-specs.ts, band-math.ts, atlas.ts, trade-card.tsx
  idl/                program IDL and types (synced by npm run sync-idl)
```

## Protocol design

- **Markets.** One market per asset, each with its own USDC vault and LP pool. Only the protocol admin creates markets, and a market is created together with its seed liquidity (1 USDC of LP shares is locked forever, so share prices can't be manipulated through an empty pool).
- **Prices.** Markets read Pyth `PriceUpdateV2` accounts: owner-checked, feed-id-checked, fully verified updates only. A trade, close or LP action first copies the latest oracle price into the market (`sync_price`); it rejects prices older than the market's `max_price_age_secs` and ignores updates whose confidence interval is wider than `max_conf_bps`. Admin-set prices exist only in builds with the `manual-oracle` feature (localnet and the devnet demo), and `config.manual_oracle_enabled` shows on chain which build is deployed. Even in those builds the admin can set the price only on a market created with the manual oracle, which on devnet is the isolated replay market; the live `SOL-PERP` and `BTC-PERP` markets read Pyth only.
- **Keepers.** `rebalance_band` moves a position to `w(P)` at the current mark. `settle_empty_position` closes positions with no equity left so their collateral returns to the pool.
- **Liquidity providers.** LPs are the counterparty to every position. They earn taker fees (on open and close) and rebalance fees, keep losing traders' collateral and pay winning traders. LP shares are priced at pool value with open positions marked at the oracle price, so deposits and withdrawals can't front-run unrealized PnL. Withdrawals must leave a reserve equal to `min_lp_reserve_bps` of the larger side's *full-size* open interest, since band positions can re-lever back to full size.
- **Payout cap.** A winning trader is paid at most their own collateral plus LP capital. Other traders' collateral is never used to pay winners.
- **Admin powers.** The admin can pause new risk (the whole protocol, or one market), change market parameters within hard-coded bounds, and hand admin to another key. The admin cannot move funds. Closing positions and withdrawing liquidity are never paused, though both still need a fresh oracle price.
- **No funding rate.** Nothing charges the crowded side. The open-interest cap and LP reserve bound the exposure; they do not price it.

### Market parameters

Parameters per cluster live in [`app/src/lib/market-specs.ts`](app/src/lib/market-specs.ts).

| | Devnet (live) | Mainnet spec (guarded launch) |
| --- | --- | --- |
| Markets | SOL-PERP, BTC-PERP | SOL-PERP, BTC-PERP, JUP-PERP |
| Max leverage | 15x / 20x | 10x / 10x / 5x |
| Taker fee | 0.05% | 0.10% |
| Rebalance fee | 0.15% / 0.10% | 0.15% / 0.15% / 0.20% |
| LP reserve | 20% of the larger side's full-size OI | 50% |
| Max position notional | none | $5,000 / $5,000 / $2,000 |
| Max open interest (full size) | none | $50,000 / $50,000 / $20,000 |
| Max LP capital | none | $250,000 / $250,000 / $100,000 |
| Max price age / confidence | 120 s / 2% | 60 s / 1% |

## Program reference

| Instruction | Signer | Purpose |
| --- | --- | --- |
| `initialize_config` | program upgrade authority | Creates the protocol config: admin, the collateral mint (must have 6 decimals) and the manual-oracle flag. Once. |
| `set_paused` / `set_admin` | admin (both keys for `set_admin`) | Pauses new positions and deposits; rotates the admin. |
| `initialize_market` | admin | Creates a market, its vault and its LP pool with seed liquidity, Pyth or manual oracle, fees, leverage, reserve and caps. |
| `update_market` | admin | Changes fees, leverage, reserve, caps, oracle tolerances or the market pause flag, all within bounds. |
| `sync_price` | anyone | Copies a newer Pyth price into the market (monotonic: never moves the mark backwards in time). |
| `update_oracle_price` | admin, `manual-oracle` builds only | Sets a manual market's price. |
| `open_band_position` | trader | Opens a long or short with a band, after checks on: pause, price freshness, `price_limit` slippage, band width and solvency, position cap, open-interest cap and LP reserve. |
| `rebalance_band` | anyone | Settles PnL at the current mark and resizes the position to `w(P)`. |
| `close_position` | trader | Settles at the current mark, takes the taker fee and pays out equity (capped as above). |
| `settle_empty_position` | anyone | Closes a position whose equity is zero. |
| `deposit_lp` / `withdraw_lp` | LP | Mints or burns pool shares at pool value with `min_shares_out` / `min_amount_out` slippage limits. |

Accounts: `ProtocolConfig`, `PerpMarket`, `BandPosition`, `LpPosition`. Closed positions stay on chain with their final payout, which is what the share cards read. The full account layouts, PDA seeds, events and all 31 error codes are in the in-app manual at `/docs/program`.

## Quick start (localnet)

Requires the Solana CLI 2.1+, Anchor 0.31.1 and Node 20+.

```bash
npm install && npm --prefix app install

# 1. Validator with the program preloaded (manual-oracle build). Leave it running.
#    The upgrade authority, protocol admin and test-USDC mint authority is .wickless-keys/authority.json
#    (created on first run, gitignored).
npm run localnet                      # or RPC_PORT=8999 npm run localnet beside another validator

# 2. The web app on http://localhost:3010
npm run dev                           # or APP_PORT=3020 npm run dev
```

If the validator isn't on `127.0.0.1:8899`, copy `app/.env.example` to `app/.env.local` and set the URLs. Open `/app`: the first request creates the protocol config, a test USDC mint, three markets with seed liquidity, and a funded demo account with one starter position.

### Running the app against devnet

Point the app at the live devnet program with your own RPC URL:

```bash
cd app
SOLANA_RPC_URL=<devnet RPC URL> WICKLESS_CLUSTER=devnet npm run dev
```

With no keypair variables set, the app is wallet-only: connect a devnet wallet that holds test USDC. The demo account, faucet, quick trade and replay need the deployment's admin and demo keys (`WICKLESS_ADMIN_KEYPAIR`, `WICKLESS_DEMO_KEYPAIR`), which are not in this repository.

### What the app does on each cluster

| | localnet | devnet | mainnet-beta |
| --- | --- | --- | --- |
| Prices | test oracle (admin-set) | Pyth | Pyth |
| Signing | demo account (server key) or your wallet | your wallet; a demo account if the server holds a demo key | **your wallet only**: the server loads no keys |
| Test USDC faucet | yes | if the server's admin key is the mint authority | no |
| Hero quick trade | yes | if the server holds a demo key | no |
| Test-oracle panel | yes | no (listed markets follow Pyth) | no |
| Wick replay | yes | with a manual-oracle build and the server keys | no |
| Market setup | automatic on first load | `npm run admin` | `npm run admin` |

The default cluster is inferred from `SOLANA_RPC_URL`, or set with `WICKLESS_CLUSTER`. Visitors can switch the app to mainnet behind a warning (see [Network switch](#network-switch)); on mainnet the app adds a priority fee.

## Configuration

Environment variables for the app (`app/.env.local`; see [`app/.env.example`](app/.env.example)):

| Variable | Default | Purpose |
| --- | --- | --- |
| `SOLANA_RPC_URL` | `http://127.0.0.1:8899` | RPC used by the API routes |
| `MAINNET_RPC_URL` | unset | RPC for the mainnet side of the network switch. Unset, mainnet is still selectable but shows "not open yet" |
| `WICKLESS_CLUSTER` | inferred from the RPC URL | `localnet`, `devnet` or `mainnet-beta` |
| `WICKLESS_ADMIN_KEYPAIR` | `.wickless-keys/authority.json` on localnet | JSON byte array. Protocol admin, test-oracle setter and test-USDC mint authority. Ignored on mainnet |
| `WICKLESS_DEMO_KEYPAIR` | `.wickless-keys/trader.json` on localnet | JSON byte array. The shared demo account. Ignored on mainnet |
| `WICKLESS_PRIORITY_FEE_MICROLAMPORTS` | 20000 on mainnet, 0 elsewhere | Compute-unit price added to wallet transactions |
| `NEXT_PUBLIC_SITE_URL` | Vercel production URL, else `http://localhost:3020` | Absolute base for share-card and `/t/` link previews |

For the scripts: `HERMES_API_KEY` or `HERMES_URL` (the public Hermes endpoint returns 401 without a key), `ANCHOR_PROVIDER_URL`, `ANCHOR_WALLET`.

> **Note on RPC keys.** RPC URLs stay on the server. The browser never talks to an RPC (wallets only sign; the server builds, simulates and relays), and `/api/overview` and error messages return the RPC origin with any key removed.

### Network switch

A deployment has a default network (`SOLANA_RPC_URL`) and, unless that default is already mainnet, a second mainnet network the visitor can switch to from the app header.

- The choice lives in a session cookie, `wickless-net`, so every new browser session starts on the default network. `?net=default` or `?net=mainnet` on `/api/overview` overrides it.
- Switching to mainnet opens a warning that must be ticked and confirmed. Closing it any other way keeps the visitor where they are. On mainnet a red banner stays on screen.
- On mainnet the server loads no keys: there is no demo account, faucet, quick trade or replay, and every transaction is signed by the visitor's wallet.
- Until the program and markets exist on mainnet, the mainnet side shows a "not open yet" screen. The landing page, quick trade and Blink always use the default network.
- Shared `/t/<position>` links and cards look the position up on the default network first, then on mainnet.

## HTTP API

All routes return `{ ok: true, ... }` or `{ ok: false, error }`. Trade and LP routes accept an optional `wallet`: with it they return an unsigned transaction for that wallet; without it the demo account signs (never on mainnet).

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/overview` | GET | Cluster, program, markets, and the caller's positions and balances |
| `/api/open` | POST | Open a band position |
| `/api/close` | POST | Close a position |
| `/api/lp` | POST | Deposit or withdraw LP capital |
| `/api/submit` | POST | Relay a wallet-signed transaction (allow-listed programs only) |
| `/api/try` | POST | Landing quick trade: a $100 position from the demo account at 3x, 5x or 10x. Rate limited per visitor and overall |
| `/api/card/:address` | GET | 1200×630 PNG PnL card for a position, read from chain (`?download=1` to save) |
| `/api/faucet` | POST | Mint test USDC to the demo account or a wallet |
| `/api/shock` | POST | Set a test-oracle market's price and run the keeper (manual markets only) |
| `/api/replay` | POST | Run a scripted wick on the isolated replay market |
| `/api/candles` | GET | Binance spot candles for the chart |
| `/api/actions/band`, `/actions.json` | GET / POST | Solana Action (Blink) |

## AI agents (MCP server)

`agent/` is an [MCP](https://modelcontextprotocol.io) server, so an AI assistant (Claude, Cursor, any MCP client) can trade Wickless. A band needs one approval to open and none to stay open: there is no liquidation price for the assistant to watch. That makes Wickless a natural fit for agents.

| Tool | Purpose |
| --- | --- |
| `wickless_get_markets`, `wickless_get_account` | Prices, limits, fees, open interest; balances and band positions |
| `wickless_suggest_band` | Suggested band, worst-case loss, and where a normal perp would liquidate |
| `wickless_prepare_open`, `wickless_prepare_close` | Check and simulate a trade without sending it |
| `wickless_execute` | Sign and send a prepared trade with the agent's key |
| `wickless_get_test_funds` | Test USDC and fee SOL (devnet) |

A person approves every trade. In `wallet` mode (the default) the agent holds no key: it returns a prefilled ticket link, and the person signs in Solflare or Phantom. In `confirm` mode the agent's key signs only after the person approves in the assistant (MCP elicitation), shown the band, the worst case and the normal-perp liquidation price. `auto` mode is for test bots. In every mode the server enforces limits on collateral, leverage and total opened per session. It also refuses any transaction that calls a program outside Wickless, and it signs on mainnet only when explicitly allowed.

```bash
cd agent && npm install
claude mcp add wickless -e WICKLESS_WALLET=<your wallet> -- node $PWD/server.mjs
```

Setup for other clients and all options: [agent/README.md](agent/README.md).

## Telegram bot and mini app

[@WicklessTradeBot](https://t.me/WicklessTradeBot) brings Wickless into Telegram:

| Command | What it does |
| --- | --- |
| `/trade SOL long $100 5x` | The suggested band, worst case and normal-perp liquidation price, with **Review in Telegram** (the app as a mini app, ticket filled in) and **Sign in Solflare** buttons |
| `/band SOL long 5x` | The suggested band for a trade |
| `/watch <wallet>` | Alerts when a band starts shrinking a position, goes flat, is back to full size, or closes |
| `/markets`, `/positions`, `/unwatch` | Prices and limits, open positions, stop alerts |

The bot holds no keys. Telegram's in-app browser cannot reach a wallet, so signing is handed to the Solflare app: its [`browse` deeplink](https://docs.solflare.com/solflare/technical/deeplinks/other-methods/browse) opens the same prefilled ticket in Solflare's browser, where the wallet connects as usual. Inside Telegram the app detects the mini app and offers **Sign with my wallet in Solflare** under the order ticket. Run it with `cd telegram && npm install && node bot.mjs` and `TELEGRAM_BOT_TOKEN` in `telegram/.env`.

## Operating a deployment

### Admin CLI

```bash
npm run admin -- status --url <rpc>                                   # config, markets, caps, vault invariant
npm run admin -- init-config --admin <pubkey> --mint <usdc-mint> --url <rpc>
npm run admin -- create-markets [--only SOL-PERP] --url <rpc>         # from app/src/lib/market-specs.ts
npm run admin -- pause | unpause --url <rpc>
npm run admin -- pause-market SOL-PERP | unpause-market SOL-PERP --url <rpc>
npm run admin -- update-market SOL-PERP --max-oi-usd 100000 --taker-fee-bps 8 --url <rpc>
```

`--url` takes an RPC URL or the shorthands `devnet`, `mainnet` and `localnet`; the default is `http://127.0.0.1:8999`. `--keypair` defaults to `$ANCHOR_WALLET` or `.wickless-keys/authority.json`. Every write to mainnet-beta prints a summary and does nothing unless `--yes` is passed. On mainnet, `init-config` requires the canonical USDC mint.

### Keeper

```bash
npm run keeper -- --url <rpc> --keypair <fee-payer.json>      # loop every 5 s
npm run keeper -- --once --dry-run --url <rpc>                # show what it would do
```

Each pass, for each market:

1. **Refresh stale feeds.** When a Pyth feed is older than half the market's max price age, the keeper pulls a signed update from Hermes and posts it through the Pyth receiver. This step needs `HERMES_API_KEY`.
2. **Rebalance.** It rebalances every open position whose band weight changed, or whose mark moved by at least `--rebalance-bps` (default 10). Batches of six go into one transaction, starting with `sync_price` on Pyth markets.
3. **Settle.** It settles positions that have no equity left.

Run at least two keepers on separate machines and RPC providers. Every position's de-risking depends on them.

## Deploying to devnet

Solana devnet no longer loads SBPF v0 programs: the loader answers `Detected sbpf_version required by the executable which are not enabled`. `anchor build` with Solana CLI 2.1 (platform-tools v1.43) produces v0, which a local validator still accepts. The devnet binary is built with the Agave 4.1 toolchain instead:

```bash
# 1. Build an SBPF v3 binary with the manual-oracle feature (Agave 4.1 cargo-build-sbf, platform-tools v1.54).
#    It also writes a new keypair into the output folder; delete it. The program id is target/deploy/wickless-keypair.json.
cd programs/wickless
cargo-build-sbf --arch v3 --features manual-oracle --sbf-out-dir ../../target/deploy-devnet
cd ../..

# 2. Deploy with the 4.1 solana CLI through a private RPC (the public devnet RPC rate-limits program deploys).
solana program deploy target/deploy-devnet/wickless.so \
  --program-id target/deploy/wickless-keypair.json \
  --keypair .wickless-keys/authority.json \
  --upgrade-authority .wickless-keys/authority.json \
  --url <devnet RPC URL>

# 3. A 6-decimal test USDC mint with the admin as mint authority, and seed capital for the admin.
spl-token create-token --decimals 6 --url <devnet RPC URL> --fee-payer .wickless-keys/authority.json --mint-authority .wickless-keys/authority.json
spl-token create-account <MINT> --owner .wickless-keys/authority.json --fee-payer .wickless-keys/authority.json --url <devnet RPC URL>
spl-token mint <MINT> 1000000 <ADMIN_TOKEN_ACCOUNT> --mint-authority .wickless-keys/authority.json --fee-payer .wickless-keys/authority.json --url <devnet RPC URL>

# 4. Config and markets. Each market needs its Pyth feed fresh at creation, so create them one at a time.
npm run admin -- init-config --admin <ADMIN_PUBKEY> --mint <MINT> --cluster devnet --url <devnet RPC URL>
npm run admin -- create-markets --only SOL-PERP --cluster devnet --url <devnet RPC URL>
npm run admin -- create-markets --only BTC-PERP --cluster devnet --url <devnet RPC URL>
```

Program rent for the roughly 500 KB binary was about 1.3 SOL. `cargo-build-sbf` writes no IDL: if the program changed, also run `anchor build` and `npm run sync-idl`.

## Mainnet runbook

1. **Audit** the program, then resolve or explicitly accept the [known limitations](#known-limitations).
2. **Decide the program id.** It is `target/deploy/wickless-keypair.json`, and it must match `declare_id!` and `Anchor.toml`.
3. **Deploy** with a plain build that has no manual oracle. Check which SBPF version mainnet accepts for your toolchain first (see [Deploying to devnet](#deploying-to-devnet)).
   ```bash
   CONFIRM_MAINNET=yes DEPLOY_KEYPAIR=~/keys/deployer.json npm run deploy:mainnet
   ```
4. **Initialize** while the deployer is still the upgrade authority. Pass `--yes` once the printed summary is right.
   ```bash
   npm run admin -- init-config --admin <admin-multisig-or-key> --mint EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v --url <mainnet-rpc> --keypair ~/keys/deployer.json --yes
   npm run admin -- create-markets --url <mainnet-rpc> --keypair <admin-key> --yes    # admin needs $1,000 USDC per market for seed liquidity
   ```
5. **Move the upgrade authority** to a multisig (Squads): `solana program set-upgrade-authority <PROGRAM_ID> --new-upgrade-authority <MULTISIG> --url mainnet-beta`. Move protocol admin there too with `set_admin`.
6. **Start the keepers** with `HERMES_API_KEY` set, and alert on keeper balance and price age.
7. **Host the app.** To add mainnet beside an existing devnet deployment, set `MAINNET_RPC_URL`; the network switch then reads mainnet. For a mainnet-only site, point `SOLANA_RPC_URL` at a mainnet RPC provider with `WICKLESS_CLUSTER=mainnet-beta` and set no keypair variables.
8. **Raise caps gradually** with `update-market` as open interest and keeper reliability are observed.

## Tests

```bash
npm run test:rust                                               # 13 unit tests: bands, solvency, fees, LP value and shares, reserve, Pyth parsing
ANCHOR_PROVIDER_URL=http://127.0.0.1:8899 npm run test:anchor   # 8 on-chain tests, against a manual-oracle validator
npm --prefix app run lint && (cd app && npx tsc --noEmit)       # app lint and types
```

The integration tests cover:

- admin-only market creation, parameter bounds and dead shares
- a −17% wick with recovery, and a +14% short squeeze
- LP pricing with open PnL, slippage limits, the reserve, the open-interest cap and the payout cap
- settling empty positions, and pause semantics
- Pyth parsing against a real mainnet `PriceUpdateV2` account, including rejection of stale or mismatched oracles

They create their own markets and leave the app's markets alone. They run against a local validator, not devnet; the devnet deployment is exercised through the app and the replay.

### Changing the program

```bash
npm run deploy:localnet     # manual-oracle build -> upgrade the local validator -> sync the IDL into the app
anchor build                # plain build (no manual oracle); run `npm run sync-idl` afterwards
```

`deploy:localnet` refuses non-local URLs, whatever the Solana CLI's default cluster is.

## Known limitations

- **Not audited.** The program has not had a security audit.
- **Devnet only, single key.** On devnet one key is the upgrade authority, the protocol admin and the test-USDC mint authority, and the build includes the `manual-oracle` feature for the replay. A mainnet build would have neither.
- **No funding rate.** Nothing charges the crowded side, so lopsided open interest is priced only by taker fees.
- **Keeper dependence.** A position only de-levers when a keeper rebalances it. If keepers stall, or price gaps between rebalances, the loss is taken at the last size and can exceed the band's worst case, up to the whole collateral. Equity never goes below zero.
- **Oracle latency.** Trades fill at the latest Pyth price no older than `max_price_age_secs`. Someone watching faster price sources can trade against a price up to that old. Short max ages, taker fees and position caps limit this; they don't remove it.
- **Discrete steps.** The worst-case check assumes a continuous move. In the on-chain replay, a −26% crash in five steps loses 81.5% of collateral, against about 70% for a continuous move.
- **LP risk.** LPs lose money when traders win. During a move, a large share of LP capital can sit in the reserve and be unavailable to withdraw. Planned for mainnet, not built: hedge the vault's net exposure on an order book such as Phoenix, so LPs are not the only counterparty.
- **Keeper's Pyth push needs an API key.** The public Hermes endpoint returns 401 without a key. The devnet keeper runs with a Pyth API key and refreshes the `BTC-PERP` feed whenever the sponsored feed falls behind; without a key, a market can wait for the sponsor's next update. `JUP-PERP` is still not created on devnet.
- **Shared demo account.** Everyone who trades without a wallet uses the same account and sees the same positions. The quick trade is rate limited in server memory only.

## Security

This is unaudited software for demonstration. Do not use it with real funds. If you find a vulnerability, please open a private security advisory on the GitHub repository rather than a public issue.

Secrets are kept out of the repository: `.wickless-keys/` and `app/.env*` (except `.env.example`) are gitignored.

## License

Released under the [MIT License](LICENSE). Copyright (c) 2026 BigManTech.
