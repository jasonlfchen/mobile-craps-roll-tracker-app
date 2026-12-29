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
# runner (about 40 s). Wait for that first bundle, then close the app; the tests launch it themselves.
# A launch right after the simulator boots sometimes never requests the bundle (metro.log stays
# empty), so relaunch when no bundle arrives. Relaunching mid-bundle is harmless: Metro reuses the
# work in progress. Each failed attempt leaves a screenshot in ios-launch/ (uploaded by the job).
# A non-terminal Metro log has no "Bundling" progress lines, only "iOS Bundled" once it is done.
# Not test-results/: Mobilewright empties that folder when the specs start.
RESULTS_DIR="$REPO_ROOT/ios-launch"
mkdir -p "$RESULTS_DIR"
bundled=0
for attempt in 1 2 3; do
  if [ "$attempt" -gt 1 ]; then
    xcrun simctl launch "$IOS_SIMULATOR_NAME" "$BUNDLE_ID" > /dev/null || true
  fi
  echo "Waiting for Metro to bundle the app for iOS (attempt $attempt of 3)..."
  for _ in $(seq 1 60); do
    if grep -q "iOS Bundled" "$METRO_LOG" 2> /dev/null; then
      bundled=1
      break
    fi
    sleep 2
  done
  if [ "$bundled" = 1 ]; then break; fi
  echo "No iOS bundle after 2 minutes; saving ios-launch-$attempt.png and relaunching the app."
  xcrun simctl io "$IOS_SIMULATOR_NAME" screenshot "$RESULTS_DIR/ios-launch-$attempt.png" > /dev/null 2>&1 || true
  xcrun simctl terminate "$IOS_SIMULATOR_NAME" "$BUNDLE_ID" > /dev/null 2>&1 || true
done
if [ "$bundled" != 1 ]; then
  xcrun simctl spawn "$IOS_SIMULATOR_NAME" log show --last 10m --style compact \
    --predicate 'process == "crapsrolltracker"' 2> /dev/null | tail -n 200 > "$RESULTS_DIR/ios-launch.log" || true
  echo "Metro did not bundle the app for iOS after 3 launches. See metro.log and ios-launch/" >&2
  echo "(screenshots and the app log) in the job artifact." >&2
  exit 1
fi

# The rest is `npm run test:ios` with the agent check in the middle. If that script changes, change
# this too. boot-simulator.sh closes the app, clears its data and opens the Simulator window, so it
# runs before the check: after it, it would disturb what was just checked (#11).
cd "$PKG_DIR"
bash ../scripts/boot-simulator.sh

# Install and start the test agent now. On a new simulator that can take longer than the limits
# inside the first spec (20 s for the agent, 60 s for the connection), and that spec could then fail
# while launching the app (#11). The specs reuse the running agent, so keep this right before them.
bash scripts/start-ios-agent.sh
specs_start="$(date +%s)"
status=0
MOBILEWRIGHT_PLATFORM=ios npm test || status=$?

# Save what the agent and the app logged in the first 5 minutes of the specs, to show which was slow
# if the first spec failed in its setup (#11). It runs in the background with a limit of 60 s, so that
# neither a failure nor a hang here can change the specs' result.
# SIGTERM first, because only that also stops the process `simctl spawn` started in the simulator.
xcrun simctl spawn "$IOS_SIMULATOR_NAME" log show --start "@$specs_start" --end "@$((specs_start + 300))" \
  --style compact --predicate 'process == "devicekit-iosUITests-Runner" OR process == "crapsrolltracker"' \
  > "$RESULTS_DIR/first-spec.log" 2> /dev/null &
log_pid=$!
for _ in $(seq 1 60); do
  kill -0 "$log_pid" 2> /dev/null || break
  sleep 1
done
if kill -TERM "$log_pid" 2> /dev/null; then
  sleep 2
  kill -KILL "$log_pid" 2> /dev/null || true
  wait "$log_pid" 2> /dev/null || true
  echo "Saving ios-launch/first-spec.log took over 60 s and was stopped." >&2
elif ! wait "$log_pid"; then
  echo "ios-launch/first-spec.log could not be saved." >&2
fi
exit "$status"
