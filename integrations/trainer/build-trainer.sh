#!/usr/bin/env bash
# Builds "המאמן של אלומה" for Windows (a folder in a zip, like the Aluma Windows app) and checks it.
# Usage:  integrations/trainer/build-trainer.sh <version, e.g. 2026.1219.1900>
#   ALUMA_TRAINER_DIR  a build folder (made here if missing)
#   ALUMA_WIN_DIR      the Aluma Windows build folder – its node_modules (electron 45.5.0 + electron-builder) and icon are used
#   ALUMA_OUT          where the zip goes
set -euo pipefail
V="${1:?version}"; HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../.." && pwd)"
T="${ALUMA_TRAINER_DIR:?set ALUMA_TRAINER_DIR}"; W="${ALUMA_WIN_DIR:?set ALUMA_WIN_DIR}"; OUT="${ALUMA_OUT:?set ALUMA_OUT}"
die() { echo "✗ $*" >&2; exit 1; }
[ -d "$W/node_modules/electron-builder" ] || die "no electron-builder in $W"
mkdir -p "$T/build" "$OUT"
[ -e "$T/node_modules" ] || ln -s "$W/node_modules" "$T/node_modules"
cp "$W/build/icon.ico" "$W/build/icon.png" "$T/build/"
cat > "$T/package.json" <<'JSON'
{ "name": "aluma-trainer-build", "private": true,
  "build": { "appId": "il.aluma.trainer", "productName": "Aluma-Trainer", "directories": { "app": "app", "output": "dist", "buildResources": "build" },
    "asar": false, "electronLanguages": ["he", "en-US"],
    "win": { "target": [{ "target": "dir", "arch": ["x64"] }], "icon": "build/icon.ico", "signExecutable": false },
    "linux": { "target": ["dir"] } } }
JSON
# the app: the window + the trainer's core + Aluma's engine (only the aluma/js files it imports – engine-files.mjs) + the
# eval sets (what must keep working)
rm -rf "$T/app" && mkdir -p "$T/app/core" "$T/app/aluma" "$T/app/evals"
cp "$HERE/app/"{main.cjs,preload.cjs,worker.mjs,index.html,ui.js} "$T/app/"
cp "$HERE/core/"*.mjs "$T/app/core/"
mkdir -p "$T/app/aluma/js"
for f in $(node "$HERE/engine-files.mjs" "$REPO/aluma/js"); do cp "$REPO/aluma/js/$f" "$T/app/aluma/js/"; done
echo '{ "type": "module", "private": true }' > "$T/app/aluma/package.json"
cp "$REPO/aluma/tests/"router-eval-[a-z].mjs "$T/app/evals/"
cp "$W/build/icon.png" "$T/app/icon.png"
printf '{ "name": "aluma-trainer", "productName": "Aluma-Trainer", "version": "%s", "private": true, "main": "main.cjs", "description": "Aluma trainer" }\n' "$V" > "$T/app/package.json"
echo "▸ Windows $V"
( cd "$T" && rm -rf dist && npx electron-builder --win --x64 > "$T/build.log" 2>&1 ) || { tail -20 "$T/build.log"; die "electron-builder failed (log: $T/build.log)"; }
rm -rf "$T/dist/Aluma-Trainer" && mv "$T/dist/win-unpacked" "$T/dist/Aluma-Trainer"
cp "$HERE/readme-trainer.txt" "$T/dist/Aluma-Trainer/קרא-אותי.txt"
node "$HERE/check-trainer.mjs" "$T/dist/Aluma-Trainer" "$V" || die "the trainer failed its check – not zipped, do not send"
rm -f "$OUT"/Aluma-Trainer_*.zip
( cd "$T/dist" && zip -qr "$OUT/Aluma-Trainer_$V.zip" Aluma-Trainer )
echo "✓ $OUT/Aluma-Trainer_$V.zip"
