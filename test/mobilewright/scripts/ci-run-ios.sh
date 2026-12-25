#!/usr/bin/env bash
# CI only: runs on a macOS runner with Metro already running on port 8081 (logging to metro.log at
# the repo root). Creates and boots a fresh iPhone simulator, builds and installs the debug app on
# it (ios/ is generated here and never committed), waits for Metro to bundle the app once, and runs
# every spec. Locally, use `npm run test:ios` instead.
#
# Set IOS_SIMULATOR_NAME to an existing simulator's UDID to skip creating one (used to try this
# script on a developer machine).
#
# Set IOS_APP_DIR to cache the build: if it holds a built crapsrolltracker.app (restored by the
# workflow, keyed on the native fingerprint), that app is installed and the ~30-minute prebuild,
# pods and Xcode build are skipped. Otherwise the app is built and copied there for the workflow
# to save.
set -euo pipefail

PKG_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$PKG_DIR/../.." && pwd)"
METRO_LOG="${METRO_LOG:-$REPO_ROOT/metro.log}"
BUNDLE_ID="$(node -p "require('$REPO_ROOT/app.json').expo.ios.bundleIdentifier")"

if [ -z "${IOS_SIMULATOR_NAME:-}" ]; then
  # The newest available iOS runtime, and the newest plain "iPhone <n>" model it supports.
  RUNTIME="$(xcrun simctl list -j runtimes |
    jq -r '[.runtimes[] | select(.platform == "iOS" and .isAvailable)] | sort_by(.version | split(".") | map(tonumber)) | last | .identifier')"
  DEVICE_TYPE="$(xcrun simctl list -j runtimes |
    jq -r --arg rt "$RUNTIME" '.runtimes[] | select(.identifier == $rt) | [.supportedDeviceTypes[] | select(.name | test("^iPhone [0-9]+$"))] | sort_by(.name | ltrimstr("iPhone ") | tonumber) | last | .identifier')"
  if [ -z "$RUNTIME" ] || [ "$RUNTIME" = null ] || [ -z "$DEVICE_TYPE" ] || [ "$DEVICE_TYPE" = null ]; then
    echo "No usable iOS runtime or iPhone device type on this runner." >&2
    xcrun simctl list runtimes >&2
    exit 1
  fi
  echo "Creating a simulator: $DEVICE_TYPE on $RUNTIME"
  IOS_SIMULATOR_NAME="$(xcrun simctl create "ui-tests" "$DEVICE_TYPE" "$RUNTIME")"
fi
export IOS_SIMULATOR_NAME
echo "Simulator under test: $IOS_SIMULATOR_NAME"

xcrun simctl bootstatus "$IOS_SIMULATOR_NAME" -b > /dev/null

cd "$REPO_ROOT"
CACHED_APP="${IOS_APP_DIR:+$IOS_APP_DIR/crapsrolltracker.app}"
if [ -n "$CACHED_APP" ] && [ -d "$CACHED_APP" ]; then
  echo "Using the cached app: $CACHED_APP"
  xcrun simctl install "$IOS_SIMULATOR_NAME" "$CACHED_APP"
  # Launching is enough: the debug app loads its bundle from the Metro on localhost:8081 by itself.
  # Don't open the dev-client link with simctl openurl: on a fresh simulator that stops at an
  # "Open in …?" prompt, which then blocks every launch the tests make.
  xcrun simctl launch "$IOS_SIMULATOR_NAME" "$BUNDLE_ID" > /dev/null
else
  echo "Building the app (no cached app)"
  # Builds, installs and opens the app on the simulator. --no-bundler: Metro is already running.
  npx expo run:ios --no-bundler --device "$IOS_SIMULATOR_NAME"
  if [ -n "$CACHED_APP" ]; then
    # The newest debug simulator build of this app, for the workflow to cache.
    # shellcheck disable=SC2012 # ls -t sorts by age; DerivedData paths have no odd characters.
    BUILT_APP="$(ls -dt "$HOME"/Library/Developer/Xcode/DerivedData/crapsrolltracker-*/Build/Products/Debug-iphonesimulator/crapsrolltracker.app 2> /dev/null | head -1)"
    if [ -z "$BUILT_APP" ]; then
      echo "Built app not found in DerivedData; nothing to cache." >&2
      exit 1
    fi
    mkdir -p "$IOS_APP_DIR"
    rm -rf "$CACHED_APP"
    cp -R "$BUILT_APP" "$CACHED_APP"
    echo "Copied $BUILT_APP to $CACHED_APP for the cache"
  fi
fi

# Opening the app makes Metro bundle it for iOS, which takes longer than a test waits on a cold
# runner. Wait for that first bundle, then close the app; the tests launch it themselves.
echo "Waiting for Metro to bundle the app for iOS..."
bundled=0
for _ in $(seq 1 90); do
  if grep -q "iOS Bundled" "$METRO_LOG" 2> /dev/null; then
    bundled=1
    break
  fi
  sleep 2
done
if [ "$bundled" != 1 ]; then
  echo "Metro did not bundle the app for iOS within 3 minutes. See metro.log." >&2
  exit 1
fi
xcrun simctl terminate "$IOS_SIMULATOR_NAME" "$BUNDLE_ID" > /dev/null 2>&1 || true

cd "$PKG_DIR"
npm run test:ios
