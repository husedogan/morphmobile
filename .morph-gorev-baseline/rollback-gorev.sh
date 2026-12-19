#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BASE_DIR="$ROOT_DIR/.morph-gorev-baseline/files"

FILES=(
  "src/components/AdminPanel.tsx"
  "src/components/LibraryScreen.tsx"
  "src/components/LinkDownloaderPro.tsx"
  "src/components/SettingsScreen.tsx"
  "src/engine/libraryDb.ts"
  "src/components/DocumentViewerModal.tsx"
  "src/components/PdfAndArchiveProModal.tsx"
  "src/engine/pdfProExtras.ts"
  "vite.config.ts"
)

for rel in "${FILES[@]}"; do
  cp "$BASE_DIR/$rel" "$ROOT_DIR/$rel"
done

rm -f "$ROOT_DIR/tests/safe-package-coverage.test.mjs"

echo "Gorev degisiklikleri basariyla geri alindi (mevcut baglanti ve telemetri yedekleri korundu)."
