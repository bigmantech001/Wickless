#!/usr/bin/env bash
# Copy the IDL and TS types from `anchor build` into the Next.js app.
set -euo pipefail
cd "$(dirname "$0")/.."
cp target/idl/wickless.json app/src/idl/wickless.json
cp target/types/wickless.ts app/src/idl/wickless.ts
echo "Synced IDL + types into app/src/idl"
