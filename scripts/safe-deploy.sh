#!/usr/bin/env bash
# Backup remote D1, record row counts, deploy, then fail if any existing rows vanished.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

STAMP="$(TZ=Asia/Dubai date +%Y%m%d-%H%M%S)"
BACKUP_DIR="${BACKUP_DIR:-/workspace/b2b-backups}"
SNAP="$BACKUP_DIR/$STAMP"
mkdir -p "$SNAP"

echo "=== Safe deploy: backup $SNAP ==="
npx tsx "$ROOT/scripts/d1-snapshot.ts" capture "$SNAP"

echo "=== Applying pending D1 migrations (after backup) ==="
npx wrangler d1 migrations apply b2b-plan --remote --force

echo "=== Building and deploying Worker ==="
npm run cf:build
npx wrangler deploy

echo "=== Verifying D1 still has every previous row ==="
npx tsx "$ROOT/scripts/d1-snapshot.ts" verify "$SNAP"
echo "=== Safe deploy finished ==="
