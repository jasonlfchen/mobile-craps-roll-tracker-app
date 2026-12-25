#!/usr/bin/env bash
# CI only: runs on a macOS runner with Metro already running on port 8081 (logging to metro.log at
# the repo root). Creates and boots a fresh iPhone simulator, builds and installs the debug app on
# it (ios/ is generated here and never committed), waits for Metro to bundle the app once, and runs
# every spec. Locally, use `npm run test:ios` instead.
#
# Set IOS_SIMULATOR_NAME to an existing simulator's UDID to skip creating one (used to try this
# script on a developer machine).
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

# Builds, installs and opens the app on the simulator. --no-bundler: Metro is already running.
cd "$REPO_ROOT"
npx expo run:ios --no-bundler --device "$IOS_SIMULATOR_NAME"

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
