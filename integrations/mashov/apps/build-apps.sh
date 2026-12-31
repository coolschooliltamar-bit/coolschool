#!/usr/bin/env bash
# Build the phone app (APK) and the Windows app (zip) the same way every time, and check each one before it may be sent.
# A build that fails its check is NOT left as Aluma.apk / Aluma-Windows_<version>.zip.
#
# Usage:  integrations/mashov/apps/build-apps.sh <version, e.g. 2026.1217.1700> [android|windows|both]
#         ALUMA_VARIANT=R before it = the pilot's app (aluma/js/pilot.js: each device draws the opening screen with or without buttons)
# Folders (set once; they hold the installed build tools, not the code – the code is always copied from this repository):
#   ALUMA_ANDROID_DIR  a Capacitor project: package.json, capacitor.config.json, android/, node_modules/
#   ALUMA_WIN_DIR      an Electron build folder: package.json (= windows/build.package.json), build/icon.*, node_modules/, app/node_modules/
#   ALUMA_OUT          where Aluma.apk and Aluma-Windows_<version>.zip go
# The Android versionCode goes up by one by itself (Android installs only a higher one).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; REPO="$(cd "$HERE/../../.." && pwd)"
V="${1:-}"; WHAT="${2:-both}"
die() { echo "✗ $*" >&2; exit 1; }
[[ "$V" =~ ^[0-9]{4}\.[0-9]{4}\.[0-9]{4}$ ]] || die "version like 2026.1217.1700"
OUT="${ALUMA_OUT:?set ALUMA_OUT}"; mkdir -p "$OUT"
# the pilot: ALUMA_VARIANT=R → Aluma-pilot.apk, Aluma-Windows-pilot_<version>.zip (A / B = always with / without the buttons → Aluma-A.apk …)
VAR="${ALUMA_VARIANT:-}"; [[ "$VAR" =~ ^[ABR]?$ ]] || die "ALUMA_VARIANT is R, A, B or empty"
export ALUMA_VARIANT="$VAR"; S="${VAR:+-$VAR}"; [ "$VAR" != R ] || S="-pilot"
# "אלומה נסיונות" (31.12): ALUMA_BETA=1 → Aluma-Beta.apk / Aluma-Beta.exe. The same code with aluma/js/beta.js switched on; another
# app id, name and data folder, so it is installed next to the regular Aluma and never replaces it. Signed with its own key:
# ALUMA_KEYSTORE=<file> (debug-style: alias androiddebugkey, password android). Use a SEPARATE ALUMA_ANDROID_DIR for it.
BETA="${ALUMA_BETA:-}"; [[ "$BETA" =~ ^1?$ ]] || die "ALUMA_BETA is 1 or empty"
[ -z "$BETA" ] || { [ -z "$VAR" ] || die "ALUMA_BETA and ALUMA_VARIANT do not go together"; S="-Beta"; [ "$WHAT" = windows ] || [ -f "${ALUMA_KEYSTORE:-}" ] || die "ALUMA_BETA needs ALUMA_KEYSTORE (the beta app's own key)"; }
export ALUMA_BETA="$BETA"
export ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"

# the code that goes in: committed, and stamped (aluma/version.json lists every file with its hash)
if ! git -C "$REPO" diff --quiet HEAD -- aluma integrations/mashov/src integrations/mashov/apps integrations/shahaf/src; then
  echo "! uncommitted changes in aluma/ or integrations/mashov – the build has them, the repository does not"; fi
( cd "$REPO" && node aluma/tools/stamp.mjs >/dev/null )
git -C "$REPO" diff --quiet -- aluma/version.json || echo "! aluma/version.json was out of date – stamped now; commit it"

android() {
  local A="${ALUMA_ANDROID_DIR:?set ALUMA_ANDROID_DIR}" G
  G="$A/android/app/build.gradle"; [ -f "$G" ] || die "no $G – ALUMA_ANDROID_DIR is not the Capacitor project"
  local VC; VC=$(( $(grep -oE 'versionCode [0-9]+' "$G" | grep -oE '[0-9]+') + 1 ))
  echo "▸ Android $V (versionCode $VC)"
  rm -rf "$A/www" && mkdir -p "$A/www/integrations/mashov"
  ALUMA_VERSION="$V" node "$HERE/android/make-index.mjs" "$A/www/index.html" >/dev/null          # the app's own start page (Mashov on)
  cp -r "$REPO/aluma" "$A/www/aluma" && rm -rf "$A/www/aluma/"{tests,server,gemini-proxy,tools}
  mkdir -p "$A/www/vendor" && cp "$REPO/vendor/"{pdf.min.js,pdf.worker.min.js,mammoth.browser.min.js} "$A/www/vendor/"   # the PDF / Word readers (aluma/js/studio.js)
  cp -r "$REPO/integrations/mashov/src" "$A/www/integrations/mashov/src" && rm -f "$A/www/integrations/mashov/src/"{server.js,whatsapp.js}
  mkdir -p "$A/www/integrations/shahaf" && cp -r "$REPO/integrations/shahaf/src" "$A/www/integrations/shahaf/src" && rm -f "$A/www/integrations/shahaf/src/server.js"   # Shahaf from the Mashov login (src/shahaf-link.js)
  sed -i -E "s/versionCode [0-9]+/versionCode $VC/; s/versionName \"[^\"]+\"/versionName \"$V\"/" "$G"
  ( cd "$A" && npx cap sync android >/dev/null 2>&1 ) || die "cap sync failed"
  cp "$HERE/android/native/"*.java "$A/android/app/src/main/java/il/aluma/app/"
  node "$HERE/android/patch-native.mjs" "$A/android/app" >/dev/null || die "could not add the native entries (manifest / gradle)"
  python3 "$HERE/android/make-icons.py" "$A/android/app/src/main/res" >/dev/null || die "could not make the app icon (python3 + Pillow)"   # Aluma's icon + splash, never Capacitor's default
  if [ -n "$BETA" ]; then                        # after patch-native: the app id only – the Java package stays il.aluma.app
    sed -i -E 's/applicationId "il\.aluma\.app[^"]*"/applicationId "il.aluma.app.beta"/' "$G"
    sed -i -E 's/>אלומה( נסיונות)?</>אלומה נסיונות</' "$A/android/app/src/main/res/values/strings.xml"
    grep -q 'il.aluma.app.beta' "$G" && [ "$(grep -c 'אלומה נסיונות' "$A/android/app/src/main/res/values/strings.xml")" -ge 2 ] || die "could not make it the beta app"
    grep -q ALUMA_KEYSTORE "$G" || printf '\nandroid { signingConfigs { debug { storeFile file(System.getenv("ALUMA_KEYSTORE")); storePassword "android"; keyAlias "androiddebugkey"; keyPassword "android" } } }\n' >> "$G"
  elif grep -q 'il.aluma.app.beta' "$G"; then die "this Android folder is the beta app's – use another ALUMA_ANDROID_DIR"; fi
  ( cd "$A/android" && ./gradlew assembleDebug -q > "$A/gradle.log" 2>&1 ) || { tail -20 "$A/gradle.log"; die "gradle failed (log: $A/gradle.log)"; }
  rm -f "$OUT/Aluma$S.apk"; cp "$A/android/app/build/outputs/apk/debug/app-debug.apk" "$OUT/Aluma$S.apk.check"
  if node "$HERE/android/check-apk.cjs" "$OUT/Aluma$S.apk.check" "$V"; then mv "$OUT/Aluma$S.apk.check" "$OUT/Aluma$S.apk"; echo "✓ $OUT/Aluma$S.apk"
  else mv "$OUT/Aluma$S.apk.check" "$OUT/Aluma$S.apk.BROKEN"; die "the APK failed its check – kept as Aluma$S.apk.BROKEN, do not send"; fi
}

windows() {
  local W="${ALUMA_WIN_DIR:?set ALUMA_WIN_DIR}"
  [ -d "$W/node_modules/electron-builder" ] || die "no electron-builder in $W – ALUMA_WIN_DIR is not the Electron build folder"
  echo "▸ Windows $V"
  rm -rf "$W/app/aluma" "$W/app/integrations/mashov" "$W/app/integrations/shahaf"
  cp -r "$REPO/aluma" "$W/app/aluma" && rm -rf "$W/app/aluma/"{tests,server,gemini-proxy,tools}
  rm -rf "$W/app/vendor" && mkdir -p "$W/app/vendor" && cp "$REPO/vendor/"{pdf.min.js,pdf.worker.min.js,mammoth.browser.min.js} "$W/app/vendor/"   # the PDF / Word readers
  mkdir -p "$W/app/integrations/mashov"
  cp -r "$REPO/integrations/mashov/src" "$REPO/integrations/mashov/public" "$W/app/integrations/mashov/"
  echo '{ "type": "module", "private": true }' > "$W/app/integrations/mashov/package.json"
  mkdir -p "$W/app/integrations/shahaf" && cp -r "$REPO/integrations/shahaf/src" "$W/app/integrations/shahaf/"   # server.js imports it (src/shahaf-link.js)
  echo '{ "type": "module", "private": true }' > "$W/app/integrations/shahaf/package.json"
  cp "$HERE/windows/"{main.cjs,preload.cjs,official-preload.cjs} "$W/app/"
  node -e 'const f=process.argv[1],p=require(f);p.version=process.argv[2];p.alumaVariant=process.argv[3]||"";p.alumaBeta=process.env.ALUMA_BETA==="1";require("fs").writeFileSync(f,JSON.stringify(p,null,2)+"\n")' "$W/app/package.json" "$V" "$VAR"
  ( cd "$W" && rm -rf dist && npx electron-builder --win --x64 > "$W/build.log" 2>&1 ) || { tail -20 "$W/build.log"; die "electron-builder failed (log: $W/build.log)"; }
  rm -rf "$W/dist/Aluma" && cp -r "$W/dist/win-unpacked" "$W/dist/Aluma"
  cp "$HERE/windows/readme-win.txt" "$W/dist/Aluma/קרא-אותי.txt"
  node "$HERE/windows/check-win.cjs" "$W/dist/Aluma" "$V" || die "the Windows build failed its check – not zipped, do not send"
  rm -f "$OUT"/Aluma-Windows${S}_*.zip
  ( cd "$W/dist" && zip -qr "$OUT/Aluma-Windows${S}_$V.zip" Aluma )
  echo "✓ $OUT/Aluma-Windows${S}_$V.zip"
  bash "$HERE/windows/make-exe.sh" "$W/dist/Aluma" "$V" "$OUT/Aluma$S.exe" "$W/build/icon.ico" || die "Aluma.exe was not made"
}

case "$WHAT" in
  android) android ;; windows) windows ;; both) android; windows ;;
  *) die "android | windows | both" ;;
esac
