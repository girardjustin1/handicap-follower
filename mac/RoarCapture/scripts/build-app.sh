#!/bin/zsh
# Build ROAR Capture and assemble build/RoarCapture.app (signed).
#
#   scripts/build-app.sh             # release build → build/RoarCapture.app (ad-hoc signed)
#   scripts/build-app.sh --install   # …and copy it to /Applications (quits a running copy first)
#   SIGN_IDENTITY=<SHA-1 or name> scripts/build-app.sh   # sign with a real certificate instead
#
# Signing and permissions: macOS remembers Accessibility / Full Disk Access per app by its
# code signature's "designated requirement". An ad-hoc signature's default requirement is
# its cdhash, which changes on every rebuild, so permission would be lost each time. The
# ad-hoc signature here sets the requirement to the bundle id alone, which stays the same
# across rebuilds; if macOS still asks again after a rebuild, remove ROAR Capture from the
# list in System Settings and add it again. A certificate (SIGN_IDENTITY, e.g. your
# "Apple Development" identity from `security find-identity -v -p codesigning`) is the
# most stable option.
set -euo pipefail
cd "${0:A:h}/.."
BUNDLE_ID=app.roarbet.capture
APP=build/RoarCapture.app

swift build -c release --product RoarCapture
BIN="$(swift build -c release --show-bin-path)/RoarCapture"

rm -rf "$APP"
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp "$BIN" "$APP/Contents/MacOS/RoarCapture"
cp Resources/Info.plist "$APP/Contents/Info.plist"
printf 'APPL????' > "$APP/Contents/PkgInfo"

IDENTITY="${SIGN_IDENTITY:--}"
if [[ "$IDENTITY" == "-" ]]; then
  codesign --force --sign - --identifier "$BUNDLE_ID" \
    -r="designated => identifier \"$BUNDLE_ID\"" "$APP"
else
  codesign --force --sign "$IDENTITY" --identifier "$BUNDLE_ID" --options runtime "$APP"
fi
codesign --verify --strict --verbose=1 "$APP"
codesign -d -r- "$APP" 2>&1 | grep designated || true
echo "built $PWD/$APP"

if [[ "${1:-}" == "--install" ]]; then
  pkill -x RoarCapture 2>/dev/null && sleep 1 || true
  rm -rf /Applications/RoarCapture.app
  ditto "$APP" /Applications/RoarCapture.app
  echo "installed /Applications/RoarCapture.app — open it with: open /Applications/RoarCapture.app"
fi
