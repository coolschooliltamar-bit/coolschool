#!/usr/bin/env bash
# The app's web files, taken from the pilot code (the same steps as the Android app).
# Usage: make-www.sh <folder with the pilot branch> [test]     test = talks to fake-mashov.mjs and runs selftest.js
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; SRC="$(cd "$1" && pwd)"; W="$HERE/www"
rm -rf "$W"; mkdir -p "$W/integrations/mashov" "$W/integrations/shahaf"
node "$SRC/integrations/mashov/apps/android/make-index.mjs" "$W/index.html"
cp -R "$SRC/aluma" "$W/aluma"; rm -rf "$W/aluma/tests" "$W/aluma/server" "$W/aluma/gemini-proxy" "$W/aluma/tools"
cp -R "$SRC/integrations/mashov/src" "$W/integrations/mashov/src"; rm -f "$W/integrations/mashov/src/server.js" "$W/integrations/mashov/src/whatsapp.js"
cp -R "$SRC/integrations/shahaf/src" "$W/integrations/shahaf/src"; rm -f "$W/integrations/shahaf/src/server.js"
if [ "${2:-}" = test ]; then
  cp "$HERE/selftest.js" "$W/aluma/selftest.js"
  node - "$W" <<'JS'
const fs = require('fs'), W = process.argv[2], sub = (f, a, b) => { const s = fs.readFileSync(f, 'utf8'); if (!s.includes(a)) throw new Error(`${f}: not found: ${a}`); fs.writeFileSync(f, s.replace(a, b)); };
sub(`${W}/integrations/mashov/src/client.js`, "'https://web.mashov.info/api'", "'http://localhost:9999/api'");
sub(`${W}/index.html`, '</body>', '<script type="module" src="selftest.js"></script>\n</body>');
JS
else
  ! grep -rq "localhost:9999\|selftest" "$W" || { echo "test code in the real build"; exit 1; }
fi
