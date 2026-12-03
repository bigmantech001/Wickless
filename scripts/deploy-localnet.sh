#!/usr/bin/env bash
# Build the program and deploy/upgrade it on a LOCAL validator, then sync the IDL into the app.
# Refuses non-local RPC URLs: the Solana CLI's own default cluster is ignored on purpose.
set -euo pipefail
cd "$(dirname "$0")/.."

RPC_URL="${SOLANA_RPC_URL:-http://127.0.0.1:8899}"
case "$RPC_URL" in
  http://127.0.0.1:*|http://localhost:*) ;;
  *) echo "Refusing to deploy: $RPC_URL is not a local validator (this script is localnet-only)."; exit 1 ;;
esac

anchor build
solana program deploy target/deploy/wickless.so \
  --program-id target/deploy/wickless-keypair.json \
  --url "$RPC_URL"
bash scripts/sync-idl.sh
