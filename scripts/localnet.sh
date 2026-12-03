#!/usr/bin/env bash
# Start a local Solana validator with the Wickless program preloaded (upgradeable).
#   npm run localnet                 # http://127.0.0.1:8899
#   RPC_PORT=8999 npm run localnet   # run beside another validator
set -euo pipefail
cd "$(dirname "$0")/.."

RPC_PORT="${RPC_PORT:-8899}"
RPC_URL="http://127.0.0.1:${RPC_PORT}"
PROGRAM_ID="AR1hu1Kswg8EconWhFgpR6CZzSRUMrb8hWqZ7yiR1tWH"
SO="target/deploy/wickless.so"
LEDGER="${LEDGER:-.anchor/localnet-ledger-${RPC_PORT}}"

if [ ! -f "$SO" ]; then
  echo "No program binary yet — running anchor build…"
  anchor build
fi

if curl -s -m 2 -X POST -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' "$RPC_URL" | grep -q '"ok"'; then
  if solana program show "$PROGRAM_ID" --url "$RPC_URL" >/dev/null 2>&1; then
    echo "A validator is already running at $RPC_URL with Wickless deployed — nothing to do."
    exit 0
  fi
  echo "A validator is already running at $RPC_URL, but Wickless isn't deployed on it."
  echo "  Deploy to it:              SOLANA_RPC_URL=$RPC_URL npm run deploy:localnet"
  echo "  Or start one elsewhere:    RPC_PORT=8999 npm run localnet"
  exit 1
fi

EXTRA_ARGS=()
if [ "$RPC_PORT" != "8899" ]; then
  # Offset every port so this validator can run next to one on the defaults.
  EXTRA_ARGS+=(--faucet-port "$((RPC_PORT + 1001))" --gossip-port "$((RPC_PORT + 2))" \
    --dynamic-port-range "$((RPC_PORT + 10))-$((RPC_PORT + 40))")
fi

mkdir -p "$(dirname "$LEDGER")"
UPGRADE_AUTHORITY="$(solana address)"
echo "Starting solana-test-validator on $RPC_URL (ledger: $LEDGER, upgrade authority: $UPGRADE_AUTHORITY)"
echo "Point the app at it with SOLANA_RPC_URL=$RPC_URL and NEXT_PUBLIC_SOLANA_RPC=$RPC_URL"
exec solana-test-validator --reset --quiet --ledger "$LEDGER" --rpc-port "$RPC_PORT" \
  ${EXTRA_ARGS[@]+"${EXTRA_ARGS[@]}"} \
  --upgradeable-program "$PROGRAM_ID" "$SO" "$UPGRADE_AUTHORITY"
