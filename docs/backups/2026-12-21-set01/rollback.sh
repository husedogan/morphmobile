#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_DIR="$(cd "$BACKUP_DIR/../../.." && pwd)"

cp -f "$BACKUP_DIR/src__components__SettingsScreen.tsx" "$ROOT_DIR/src/components/SettingsScreen.tsx"
cp -f "$BACKUP_DIR/src__components__AdminPanel.tsx" "$ROOT_DIR/src/components/AdminPanel.tsx"
cp -f "$BACKUP_DIR/src__engine__libraryDb.ts" "$ROOT_DIR/src/engine/libraryDb.ts"
cp -f "$BACKUP_DIR/src__engine__downloadQueueStore.ts" "$ROOT_DIR/src/engine/downloadQueueStore.ts"
cp -f "$BACKUP_DIR/src__App.tsx" "$ROOT_DIR/src/App.tsx"
cp -f "$BACKUP_DIR/docs__AI_STUDIO_UNIFIED_AUDIT_REPORT.md" "$ROOT_DIR/docs/AI_STUDIO_UNIFIED_AUDIT_REPORT.md"
cp -f "$BACKUP_DIR/docs__MORPH_UNIFIED_ROADMAP_AND_PROMPT.md" "$ROOT_DIR/docs/MORPH_UNIFIED_ROADMAP_AND_PROMPT.md"

rm -f "$ROOT_DIR/src/engine/prefsBackup.ts"
rm -f "$ROOT_DIR/tests/set01-prefs-and-fixes.test.mjs"

echo "Rollback complete for 2026-12-21-set01."
