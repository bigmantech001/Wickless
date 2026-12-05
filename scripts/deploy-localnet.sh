#!/usr/bin/env bash
# Rebuild the program (manual-oracle feature) and upgrade it on a LOCAL validator started by
# scripts/localnet.sh, then sync the IDL into the app.
# Refuses non-local RPC URLs: the Solana CLI's own default cluster is ignored on purpose.
set -euo pipefail
cd "$(dirname "$0")/.."

RPC_URL="${SOLANA_RPC_URL:-http://127.0.0.1:8899}"
case "$RPC_URL" in
  http://127.0.0.1:*|http://localhost:*) ;;
  *) echo "Refusing to deploy: $RPC_URL is not a local validator (this script is localnet-only)."; exit 1 ;;
esac
AUTHORITY=".wickless-keys/authority.json"
if [ ! -f "$AUTHORITY" ]; then
  echo "No $AUTHORITY — start the validator with npm run localnet first."
  exit 1
fi

anchor build -- --features manual-oracle
solana airdrop 10 "$(solana-keygen pubkey "$AUTHORITY")" --url "$RPC_URL" >/dev/null 2>&1 || true
solana program deploy target/deploy/wickless.so \
  --program-id target/deploy/wickless-keypair.json \
  --upgrade-authority "$AUTHORITY" \
  --keypair "$AUTHORITY" \
  --url "$RPC_URL"
bash scripts/sync-idl.sh
