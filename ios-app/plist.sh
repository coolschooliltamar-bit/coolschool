#!/usr/bin/env bash
# Info.plist: why the app asks for the microphone / camera (without these texts iOS closes the app when it asks).
# Usage: plist.sh <Info.plist> <version> <build> [test]
set -euo pipefail
P="$1"; B=/usr/libexec/PlistBuddy
put() { "$B" -c "Delete :$1" "$P" 2>/dev/null || true; "$B" -c "Add :$1 $2 $3" "$P"; }
put NSMicrophoneUsageDescription string "כדי לדבר עם אלומה במקום להקליד"
put NSSpeechRecognitionUsageDescription string "כדי לכתוב את מה שאומרים לאלומה"
put NSCameraUsageDescription string "כדי לצלם תמונה ולצרף אותה לשאלה"
put CFBundleDevelopmentRegion string he
put CFBundleShortVersionString string "$2"
put CFBundleVersion string "$3"
if [ "${4:-}" = test ]; then
  "$B" -c "Add :NSAppTransportSecurity dict" -c "Add :NSAppTransportSecurity:NSAllowsLocalNetworking bool true" "$P"   # the fake Mashov on this Mac only
fi
