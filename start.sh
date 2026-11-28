#!/usr/bin/env bash
# One command for the whole demo: builds the website (first run, or with --rebuild),
# then starts the backend, which serves it at http://localhost:8000/
#   ./start.sh            start (build the site if frontend/dist is missing)
#   ./start.sh --rebuild  rebuild the site first (after changing frontend code)
set -euo pipefail
cd "$(dirname "$0")"

REBUILD=0
if [ "${1:-}" = "--rebuild" ]; then REBUILD=1; shift; fi

if [ "$REBUILD" = 1 ] || [ ! -f frontend/dist/index.html ]; then
  if ! command -v npm >/dev/null 2>&1; then
    echo "npm not found: install Node 20+ to build the website, or run backend/run.sh for the API and classic dashboard only." >&2
    exit 1
  fi
  echo "› building the website (frontend/dist)…"
  (cd frontend && { [ -d node_modules ] || npm install --no-audit --no-fund; } && npm run build)
fi

echo "› starting Voithos on http://localhost:${PORT:-8000}/"
echo "    bedside    /bedside/      dashboard  /dashboard/"
echo "    tutorial   /tutorial/     classic    /classic   console  /console"
exec backend/run.sh "$@"
