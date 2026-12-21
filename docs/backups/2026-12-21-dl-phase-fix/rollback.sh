#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$BACKUP_DIR/../../.." && pwd)"

cp -f "$BACKUP_DIR/src__engine__linkDownloader.ts" "$ROOT_DIR/src/engine/linkDownloader.ts"
cp -f "$BACKUP_DIR/src__components__JobOverlay.tsx" "$ROOT_DIR/src/components/JobOverlay.tsx"
cp -f "$BACKUP_DIR/scripts__android-plugin__MorphEnginesPlugin.java" "$ROOT_DIR/scripts/android-plugin/MorphEnginesPlugin.java"

rm -f "$ROOT_DIR/tests/dl-phase-and-99-fix.test.mjs"

echo "Rollback complete for 2026-12-21-dl-phase-fix."
