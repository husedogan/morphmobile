#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "$0")/../../.." && pwd)"
cp -R "$ROOT_DIR/docs/backups/2026-12-20-unified/files/." "$ROOT_DIR/"
echo "2026-12-20 unified rollback tamamlandi."
