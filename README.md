# Wickless

Perpetual futures on Solana where a price band you choose replaces the liquidation price.

A standard perp holds full size until the liquidation price, then closes the position and keeps the remaining margin. A Wickless position carries a band `[P_low, P_high]` instead. As the oracle price moves into the band, keepers shrink the position along a straight ramp, settling the loss so far into USDC. If price comes back, the same ramp adds the size back. A wick through the old liquidation price costs a slice of the position instead of all of it.

For a long (a short mirrors it):

```
w(P) = clamp((P - P_low) / (P_high - P_low), 0, 1)        active size = w(P) x full size
```

The program refuses bands where running price continuously through the whole band would cost more than 92% of collateral, fees included, and bands narrower than 0.5%.

> **Status: unaudited.** The program has guarded-launch controls (per-market caps, pause, bounded parameters, oracle checks), but it has not been audited. Do not deploy it to mainnet with real funds before an audit. See [Known limitations](#known-limitations).

## How the protocol works

- **Markets.** One market per asset (`SOL-PERP`, `BTC-PERP`, `JUP-PERP`), each with its own USDC vault and LP pool. Only the protocol admin creates markets, and a market is created together with its seed liquidity (1 USDC of LP shares is locked forever, so share prices can't be manipulated through an empty pool).
- **Prices.** Mainnet builds read only Pyth pull-oracle accounts (`PriceUpdateV2`, fully verified, owner-checked, feed-id-checked). A trade, close or LP action first copies the latest oracle price into the market (`sync_price`); it rejects prices older than the market's `max_price_age_secs` and ignores updates whose confidence interval is wider than `max_conf_bps`. Admin-set prices exist only in builds with the `manual-oracle` feature (localnet and demos), and `config.manual_oracle_enabled` shows on-chain which build is deployed.
- **Keepers.** `rebalance_band` is permissionless: anyone can move a position to `w(P)` at the current mark and is paid nothing; the position pays a small rebalance fee on the size changed, which goes to LPs. `settle_empty_position` closes positions with no equity left so their collateral returns to the pool.
- **Liquidity providers.** LPs are the counterparty to every position. They earn taker fees (on open and close) and rebalance fees, keep losing traders' collateral and pay winning traders. LP shares are priced at pool value with open positions marked at the oracle price, so deposits and withdrawals can't front-run unrealised PnL. Withdrawals must leave a reserve equal to `min_lp_reserve_bps` of the larger side's *full-size* open interest, since band positions can re-lever back to full size.
- **Payout cap.** A winning trader is paid at most their own collateral plus LP capital. Other traders' collateral is never used to pay winners.
- **Admin powers.** The admin can pause new risk (the whole protocol, or one market), change market parameters within hard-coded bounds, and hand admin to another key. The admin cannot move funds. Closing positions and withdrawing liquidity are never paused, though both still need a fresh oracle price.

### Instructions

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

If the validator isn't on `127.0.0.1:8899`, copy `app/.env.example` to `app/.env.local` and set the URLs. Open `/app`: the first request creates the protocol config, a test USDC mint, the three markets with seed liquidity, and a funded demo account with one starter position.

### What the app does on each cluster

| | localnet | devnet | mainnet-beta |
| --- | --- | --- | --- |
| Prices | test oracle (admin-set) | Pyth | Pyth |
| Signing | demo account (server key) or your wallet | your wallet; a demo key if `WICKLESS_DEMO_KEYPAIR` is set | **your wallet only**: the server loads no keys |
| Test USDC faucet | yes | only if the server key is the mint authority | no |
| Test-oracle panel and wick replay | yes | only with a manual-oracle build | no |
| Market setup | automatic on first load | `npm run admin` | `npm run admin` |

The cluster is inferred from `SOLANA_RPC_URL`, or set with `WICKLESS_CLUSTER`. On mainnet the app also shows a risk notice that must be acknowledged before trading, adds a priority fee, and relays only transactions that call Wickless, the associated-token program or the compute-budget program.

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

`--keypair` defaults to `$ANCHOR_WALLET` or `.wickless-keys/authority.json`. Every write to mainnet-beta prints a summary and does nothing unless `--yes` is passed. On mainnet, `init-config` requires the canonical USDC mint.

Market parameters per cluster live in [`app/src/lib/market-specs.ts`](app/src/lib/market-specs.ts). The mainnet specs are a guarded launch:

| | SOL-PERP | BTC-PERP | JUP-PERP |
| --- | --- | --- | --- |
| Max leverage | 10x | 10x | 5x |
| Max position notional | $5,000 | $5,000 | $2,000 |
| Max open interest (full size) | $50,000 | $50,000 | $20,000 |
| Max LP capital | $250,000 | $250,000 | $100,000 |
| Taker / rebalance fee | 0.10% / 0.15% | 0.10% / 0.15% | 0.10% / 0.20% |
| LP reserve | 50% of the larger side's full-size OI | same | same |
| Max price age / confidence | 60 s / 1% | same | same |

### Keeper

```bash
npm run keeper -- --url <rpc> --keypair <fee-payer.json>      # loop every 5 s
npm run keeper -- --once --dry-run --url <rpc>                # show what it would do
```

Each pass, for each market:

1. **Refresh stale feeds.** When a Pyth feed is older than half the market's max price age, the keeper pulls a signed update from Hermes and posts it to the sponsored feed account through the Pyth receiver.
2. **Rebalance.** It rebalances every open position whose band weight changed, or whose mark moved by at least `--rebalance-bps` (default 10). Batches of six go into one transaction, each starting with `sync_price`.
3. **Settle.** It settles positions that have no equity left.

The public Hermes endpoint now requires an API key: set `HERMES_API_KEY`, or point `HERMES_URL` at a provider's Hermes endpoint. Run at least two keepers on separate machines and RPC providers. Every position's de-risking depends on them.

### Mainnet runbook

1. **Audit** the program, then resolve or explicitly accept the [known limitations](#known-limitations).
2. **Decide the program id.** It is `target/deploy/wickless-keypair.json`, and it must match `declare_id!` and `Anchor.toml`.
3. **Deploy** with a plain build that has no manual oracle:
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
7. **Host the app** with `SOLANA_RPC_URL` and `NEXT_PUBLIC_SOLANA_RPC` pointing at a mainnet RPC provider and `WICKLESS_CLUSTER=mainnet-beta`. Set no keypair variables.
8. **Raise caps gradually** with `update-market` as open interest and keeper reliability are observed.

## Known limitations

- **Not audited.** The program has not had a security audit.
- **No funding rate.** Nothing charges the crowded side, so lopsided open interest is priced only by taker fees. The open-interest cap and LP reserve bound the exposure, but don't price it.
- **Keeper dependence.** A position only de-levers when a keeper rebalances it. If keepers stall, or price gaps between rebalances, the loss is taken at the last size and can exceed the band's worst case, up to the whole collateral. Equity never goes below zero.
- **Oracle latency.** Trades fill at the latest Pyth price no older than `max_price_age_secs`. Someone watching faster price sources can trade against a price up to that old. Short max ages, taker fees and position caps limit this; they don't remove it.
- **Discrete steps.** The worst-case check assumes a continuous move. In the on-chain replay, a -26% crash in five steps loses 81.5% of collateral, against about 70% for a continuous move.
- **LP risk.** LPs lose money when traders win. During a move, a large share of LP capital can sit in the reserve and be unavailable to withdraw.
- **Pyth push path untested live.** The keeper's Hermes → receiver path was verified against the package APIs and on localnet fixtures, but not on devnet or mainnet: devnet airdrops were rate-limited, and Hermes now needs an API key.

## Tests

```bash
npm run test:rust                                               # math: bands, solvency, fees, LP value and shares, reserve
ANCHOR_PROVIDER_URL=http://127.0.0.1:8899 npm run test:anchor   # on-chain, against a manual-oracle validator
```

The integration tests cover:

- admin-only market creation, parameter bounds and dead shares
- a -17% wick with recovery, and a +14% short squeeze
- LP pricing with open PnL, slippage limits, the reserve, the open-interest cap and the payout cap
- settling empty positions, and pause semantics
- Pyth parsing against a real mainnet `PriceUpdateV2` account, including rejection of stale or mismatched oracles

They create their own markets and leave the app's markets alone.

## Changing the program

```bash
npm run deploy:localnet     # manual-oracle build -> upgrade the local validator -> sync the IDL into the app
anchor build                # mainnet build (no manual oracle); run `npm run sync-idl` afterwards
```

`deploy:localnet` refuses non-local URLs, whatever the Solana CLI's default cluster is.

## Layout

```
programs/wickless/   Anchor program: instructions/, oracle.rs (Pyth), math.rs, state.rs
tests/               integration tests
app/                 Next.js app: landing page, /app (trade, liquidity, wick replay), API routes
scripts/             localnet, deploys, admin CLI, keeper, Pyth fixture
```

## License

MIT
