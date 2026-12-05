#!/usr/bin/env bash
# Deploy Wickless to mainnet-beta. Spends real SOL (~3-4 SOL of program rent plus fees).
#
#   CONFIRM_MAINNET=yes bash scripts/deploy-mainnet.sh --keypair ~/keys/deployer.json [--url RPC_URL]
#   CONFIRM_MAINNET=yes DEPLOY_KEYPAIR=~/keys/deployer.json npm run deploy:mainnet
#
# The program is built WITHOUT the manual-oracle feature: on mainnet prices come only from Pyth,
# and config.manual_oracle_enabled is false on-chain for anyone to check.
#
# Before running this:
#   - the program has been audited (it has not been, as of writing)
#   - target/deploy/wickless-keypair.json is the program id you intend to use
#     (declare_id! in programs/wickless/src/lib.rs and Anchor.toml must match it)
#   - the deployer key holds enough SOL: `solana program deploy` reports the exact amount if short
set -euo pipefail
cd "$(dirname "$0")/.."

KEYPAIR="${DEPLOY_KEYPAIR:-}"
URL="${MAINNET_RPC_URL:-https://api.mainnet-beta.solana.com}"
while [ $# -gt 0 ]; do
  case "$1" in
    --keypair) KEYPAIR="$2"; shift 2 ;;
    --url) URL="$2"; shift 2 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; exit 1 ;;
  esac
done

if [ "${CONFIRM_MAINNET:-}" != "yes" ]; then
  echo "Refusing to deploy: set CONFIRM_MAINNET=yes to deploy to mainnet-beta." >&2
  exit 1
fi
if [ -z "$KEYPAIR" ]; then
  echo "Give the deployer (upgrade authority) key with --keypair PATH or DEPLOY_KEYPAIR." >&2
  exit 1
fi
KEYPAIR="${KEYPAIR/#\~/$HOME}"
if [ ! -f "$KEYPAIR" ]; then
  echo "Keypair not found: $KEYPAIR" >&2
  exit 1
fi
case "$URL" in
  *127.0.0.1*|*localhost*|*devnet*|*testnet*) echo "--url must be a mainnet-beta RPC (got $URL)" >&2; exit 1 ;;
esac

PROGRAM_KEYPAIR="target/deploy/wickless-keypair.json"
PROGRAM_ID="$(solana-keygen pubkey "$PROGRAM_KEYPAIR")"
DECLARED="$(grep -oE 'declare_id!\("[1-9A-HJ-NP-Za-km-z]+"\)' programs/wickless/src/lib.rs | grep -oE '[1-9A-HJ-NP-Za-km-z]{32,44}')"
if [ "$PROGRAM_ID" != "$DECLARED" ]; then
  echo "Program keypair ($PROGRAM_ID) does not match declare_id! ($DECLARED)." >&2
  exit 1
fi
DEPLOYER="$(solana-keygen pubkey "$KEYPAIR")"

echo "Building the program for mainnet (no manual-oracle feature)…"
anchor build
bash scripts/sync-idl.sh

echo
echo "Program id : $PROGRAM_ID"
echo "Deployer   : $DEPLOYER (becomes the upgrade authority)"
echo "RPC        : $URL"
echo "Balance    : $(solana balance "$DEPLOYER" --url "$URL")"
echo "Binary     : $(wc -c < target/deploy/wickless.so | tr -d ' ') bytes"
echo

solana program deploy target/deploy/wickless.so \
  --url "$URL" \
  --keypair "$KEYPAIR" \
  --program-id "$PROGRAM_KEYPAIR" \
  --upgrade-authority "$KEYPAIR" \
  --with-compute-unit-price 50000 \
  --max-sign-attempts 50

cat <<EOF

Deployed $PROGRAM_ID to mainnet-beta.

Next steps:
  1. Create the protocol config (the upgrade authority signs; admin can be a separate key):
       npm run admin -- init-config --url $URL --keypair $KEYPAIR \\
         --admin <ADMIN_PUBKEY> --mint EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v --yes
  2. Fund the admin's USDC account with the seed LP capital (see MARKET_SPECS["mainnet-beta"]), then:
       npm run admin -- create-markets --url $URL --keypair <ADMIN_KEYPAIR> --yes
  3. Run the keeper continuously (it refreshes Pyth feeds and rebalances bands; positions only
     de-lever when it runs):
       npm run keeper -- --url $URL --keypair <KEEPER_KEYPAIR>
  4. Check everything:
       npm run admin -- status --url $URL

Strongly recommended: move the upgrade authority to a multisig (e.g. Squads) so a single key
cannot replace the program:
       solana program set-upgrade-authority $PROGRAM_ID --url $URL --keypair $KEYPAIR \\
         --new-upgrade-authority <SQUADS_VAULT_PUBKEY> --skip-new-upgrade-authority-signer-check
EOF
