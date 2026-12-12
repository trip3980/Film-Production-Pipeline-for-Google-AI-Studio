#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

echo "============================================================================"
echo "  Google Flow Feature-Film Studio v2.3.0 — Linux Quick Launcher"
echo "============================================================================"

if [ ! -f "dist/index.html" ]; then
  if ! command -v npm >/dev/null 2>&1; then
    echo "For zero-install portable mode, download Google-Flow-Film-Studio-2.3.0-Linux-x64.AppImage from GitHub Releases."
    exit 1
  fi
  if [ ! -d "node_modules" ]; then
    npm install
  fi
  npm run build
fi

if command -v npx >/dev/null 2>&1; then
  if command -v xdg-open >/dev/null 2>&1; then
    (sleep 1 && xdg-open "http://127.0.0.1:4173" >/dev/null 2>&1 || true) &
  fi
  npx vite preview --port 4173 --host 127.0.0.1
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "dist/index.html"
fi
