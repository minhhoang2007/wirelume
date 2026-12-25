#!/bin/bash
# Builds the macOS app and installs it into /Applications.
#
#   ./build.sh                 build and install (uses Yosys and Icarus Verilog from Homebrew,
#                              or the ones in ./tools if that folder exists)
#   ./build.sh --dist arm64    build build/WireLume-mac-apple-silicon.dmg for GitHub Releases
#   ./build.sh --dist x86_64   build build/WireLume-mac-intel.dmg
#
# For --dist, ./tools must hold the matching OSS CAD Suite subset (scripts/bundle_tools.py).
# Needs Xcode or the Command Line Tools (xcode-select --install).
set -e
cd "$(dirname "$0")"

APP_NAME="WireLume"
BUNDLE_ID="local.wirelume.app"
EXECUTABLE="WireLume"

if ! command -v swiftc >/dev/null 2>&1; then
  echo "swiftc not found. Install Xcode or run: xcode-select --install"
  exit 1
fi

DIST=""
if [ "$1" = "--dist" ]; then
  DIST="$2"
  case "$DIST" in
    arm64) DMG="$APP_NAME-mac-apple-silicon.dmg" ;;
    x86_64) DMG="$APP_NAME-mac-intel.dmg" ;;
    *) echo "usage: ./build.sh --dist arm64|x86_64"; exit 1 ;;
  esac
  if [ ! -x tools/bin/yosys ]; then
    echo "tools/bin/yosys not found. Run scripts/bundle_tools.py first."
    exit 1
  fi
fi

APP="build/$APP_NAME.app"
rm -rf build
mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"
cp macos/Info.plist "$APP/Contents/"
cp macos/AppIcon.icns "$APP/Contents/Resources/"
rsync -a --exclude .data --exclude __pycache__ app/ "$APP/Contents/Resources/app/"
if [ -d tools ]; then
  rsync -a tools/ "$APP/Contents/Resources/tools/"
fi

echo "Compiling..."
BIN="$APP/Contents/MacOS/$EXECUTABLE"
if [ -n "$DIST" ]; then
  swiftc -O -target "$DIST-apple-macos11" macos/main.swift -o "$BIN" -framework Cocoa -framework WebKit
else
  swiftc -O macos/main.swift -o "$BIN" -framework Cocoa -framework WebKit
fi
codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || true

if [ -n "$DIST" ]; then
  # A disk image with the app and a shortcut to Applications, so installing is one drag.
  STAGE="build/dmg"
  mkdir -p "$STAGE"
  cp -R "$APP" "$STAGE/"
  ln -s /Applications "$STAGE/Applications"
  hdiutil create -volname "$APP_NAME" -srcfolder "$STAGE" -ov -format UDZO "build/$DMG" >/dev/null
  rm -rf "$STAGE"
  echo "Done: build/$DMG"
  exit 0
fi

echo "Installing to /Applications..."
for old in "$BUNDLE_ID" local.veriloglab.app; do
  osascript -e "tell application id \"$old\" to quit" >/dev/null 2>&1 || true
done
sleep 1
lsof -ti tcp:7788 2>/dev/null | xargs kill 2>/dev/null || true  # a server left from an old build
rm -rf "/Applications/$APP_NAME.app"
cp -R "$APP" /Applications/
xattr -dr com.apple.quarantine "/Applications/$APP_NAME.app" 2>/dev/null || true
touch "/Applications/$APP_NAME.app"
killall Dock 2>/dev/null || true  # refresh the icon cache

echo "Done."
open "/Applications/$APP_NAME.app"
