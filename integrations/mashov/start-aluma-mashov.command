#!/bin/bash
# Aluma + Mashov (local) – double-click on Mac, or run: bash start-aluma-mashov.command
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is not installed. Install it from https://nodejs.org (LTS), then run this file again."
  open https://nodejs.org 2>/dev/null || xdg-open https://nodejs.org 2>/dev/null
  read -r -p "Press Enter to close"
  exit 1
fi
[ -d node_modules ] || { echo "Installing (first time only)..."; npm install --no-audit --no-fund || exit 1; }
echo "Aluma + Mashov is starting. Keep this window open; close it (or Ctrl+C) to stop."
node src/server.js --open
