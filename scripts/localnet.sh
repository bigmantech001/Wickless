#!/usr/bin/env bash
# Start a local Solana validator for Wickless:
#   - the program, built with the `manual-oracle` feature, upgradeable by the localnet admin key
#   - a Pyth SOL/USD price account at its real address (fixed price, published at startup)
#
#   npm run localnet                 # http://127.0.0.1:8899
#   RPC_PORT=8999 npm run localnet   # run beside another validator
#   SKIP_BUILD=1 npm run localnet    # reuse target/deploy/wickless.so
#
# The localnet admin key (.wickless-keys/authority.json, gitignored) is the upgrade authority,
# the protocol admin and the test USDC mint authority. The app and the tests both use it.
set -euo pipefail
cd "$(dirname "$0")/.."

RPC_PORT="${RPC_PORT:-8899}"
RPC_URL="http://127.0.0.1:${RPC_PORT}"
PROGRAM_ID="AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH"
SO="target/deploy/wickless.so"
LEDGER="${LEDGER:-.anchor/localnet-ledger-${RPC_PORT}}"
AUTHORITY=".wickless-keys/authority.json"
FIXTURES=".anchor/fixtures"

if curl -s -m 2 -X POST -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' "$RPC_URL" | grep -q '"ok"'; then
  if solana program show "$PROGRAM_ID" --url "$RPC_URL" >/dev/null 2>&1; then
    echo "A validator is already running at $RPC_URL with Wickless deployed — nothing to do."
    exit 0
  fi
  echo "A validator is already running at $RPC_URL, but Wickless isn't deployed on it."
  echo "  Start one elsewhere:  RPC_PORT=8999 npm run localnet"
  exit 1
fi

mkdir -p .wickless-keys "$FIXTURES" "$(dirname "$LEDGER")"
if [ ! -f "$AUTHORITY" ]; then
  solana-keygen new --no-bip39-passphrase --silent --outfile "$AUTHORITY"
  chmod 600 "$AUTHORITY"
fi

if [ "${SKIP_BUILD:-}" != "1" ] || [ ! -f "$SO" ]; then
  echo "Building the program with the manual-oracle feature (localnet only)…"
  anchor build -- --features manual-oracle
  bash scripts/sync-idl.sh
fi

node scripts/pyth-fixture.mjs "$FIXTURES/pyth-sol-usd.json" "${PYTH_PRICE:-200}"

EXTRA_ARGS=()
if [ "$RPC_PORT" != "8899" ]; then
  # Offset every port so this validator can run next to one on the defaults.
  EXTRA_ARGS+=(--faucet-port "$((RPC_PORT + 1001))" --gossip-port "$((RPC_PORT + 2))" \
    --dynamic-port-range "$((RPC_PORT + 10))-$((RPC_PORT + 40))")
fi

ADMIN="$(solana-keygen pubkey "$AUTHORITY")"
echo "Starting solana-test-validator on $RPC_URL (ledger: $LEDGER, admin: $ADMIN)"
echo "Point the app at it with SOLANA_RPC_URL=$RPC_URL and NEXT_PUBLIC_SOLANA_RPC=$RPC_URL"
exec solana-test-validator --reset --quiet --ledger "$LEDGER" --rpc-port "$RPC_PORT" \
  ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"} \
  --upgradeable-program "$PROGRAM_ID" "$SO" "$ADMIN" \
  --account-dir "$FIXTURES"
