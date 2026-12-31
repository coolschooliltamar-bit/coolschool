#!/usr/bin/env bash
# Aluma.exe – the one-file app (aluma-exe.nsi) from a checked app folder.
# Usage: make-exe.sh <dist/Aluma> <version> <out.exe> <icon.ico>     (makensis + the 7z plugin come from electron-builder's cache)
set -euo pipefail
SRC="$1"; V="$2"; OUT="$3"; ICON="$4"; HERE="$(cd "$(dirname "$0")" && pwd)"; C="${ELECTRON_BUILDER_CACHE:-$HOME/.cache/electron-builder}"
NSIS="$(ls -d "$C"/nsis-3*/nsis-3*/ | head -1)"; PLUG="$(ls -d "$C"/nsis-resources-*/nsis-resources-*/plugins/x86-unicode | head -1)"
Z="$(find "$C" -path '*7zip*' -type f \( -name 7zz -o -name 7za \) -path '*linux*' | grep -E 'x64|linux' | head -1)"; [ -n "$Z" ] || Z="$(command -v 7z)"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
( cd "$SRC" && "$Z" a -bd -bso0 -mx=9 -m0=LZMA2 -mf=BCJ -mtc=off -mtm=off -mta=off "$T/app.7z" . )
rm -f "$OUT"
NSISDIR="${NSIS%/}" "$NSIS/linux/makensis" -V2 -INPUTCHARSET UTF8 ${ALUMA_BETA:+-DBETA} "-DVERSION=$V" "-DPAYLOAD=$T/app.7z" "-DOUT=$OUT" "-DICON=$ICON" "-DPLUGINS=$PLUG" "$HERE/aluma-exe.nsi"
echo "✓ $OUT ($(du -m "$OUT" | cut -f1) MB)"
