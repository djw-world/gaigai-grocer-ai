#!/usr/bin/env bash
set -euo pipefail

if [[ "${1:-}" == "--help" || $# -lt 2 ]]; then
  echo "Usage: $0 <prd-slug> <in-progress|done|failed>"
  echo "Moves the PRD file to the target stage folder and appends a line to builds/STATUS.md."
  exit 0
fi

SLUG="$1"
STATE="$2"
TIMESTAMP="$(date -u '+%Y-%m-%d %H:%M UTC')"

mkdir -p builds/pending builds/in-progress builds/done builds/failed builds/logs

SRC=$(find builds/pending builds/in-progress -maxdepth 1 -name "*${SLUG}*.md" ! -name "*-PLAN.md" | head -n 1 || true)
if [[ -n "$SRC" ]]; then
  BASENAME="$(basename "$SRC")"
  mv "$SRC" "builds/${STATE}/${BASENAME}"
  echo "Moved $SRC -> builds/${STATE}/${BASENAME}"
else
  echo "No matching PRD found for slug '${SLUG}' in pending/ or in-progress/."
fi

if [[ ! -f builds/STATUS.md ]]; then
  echo "# Build Status Log" > builds/STATUS.md
  echo "" >> builds/STATUS.md
  echo "| Timestamp | Slug | Status |" >> builds/STATUS.md
  echo "| :--- | :--- | :--- |" >> builds/STATUS.md
fi

echo "| ${TIMESTAMP} | \`${SLUG}\` | **${STATE^^}** |" >> builds/STATUS.md
