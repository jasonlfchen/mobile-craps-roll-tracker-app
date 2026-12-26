#!/usr/bin/env bash
# Boot the iOS simulator whose UDID is in IOS_SIMULATOR_NAME, unless it is already running, and
# reset the app's data on it. It does not run tests: chain it in package.json with `&&`,
# e.g. "bash ../scripts/boot-simulator.sh && ...". Shared by test/mobilewright and test/wdio.
# It never touches the simulator in IOS_MANUAL_NAME (kept for manual testing) and never erases one.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

list_simulators() {
  echo "Available simulators (name and UDID):" >&2
  xcrun simctl list devices available | grep -E '^\s+.+\([0-9A-F-]{36}\)' | sed 's/^ */  /' >&2
}

if [ -z "${IOS_SIMULATOR_NAME:-}" ]; then
  echo "IOS_SIMULATOR_NAME is not set. Choose the simulator to test on, then export its UDID" >&2
  echo "(in the terminal, or in ~/.zshrc to keep it):" >&2
  echo '  export IOS_SIMULATOR_NAME="<UDID from the list below>"' >&2
  list_simulators
  exit 1
fi
UDID="$IOS_SIMULATOR_NAME"
if [ -n "${IOS_MANUAL_NAME:-}" ] && [ "$UDID" = "$IOS_MANUAL_NAME" ]; then
  echo "IOS_SIMULATOR_NAME is the manual-testing simulator (IOS_MANUAL_NAME). Use a separate one." >&2
  exit 1
fi
if ! grep -Fq "($UDID)" <<< "$(xcrun simctl list devices available)"; then
  echo "No available simulator has the UDID '$UDID'." >&2
  list_simulators
  exit 1
fi

if ! grep -Fq "($UDID)" <<< "$(xcrun simctl list devices booted)"; then
  echo "Booting simulator $UDID..."
  xcrun simctl boot "$UDID"
fi
# Waits until the simulator has finished booting (no-op when it already has).
xcrun simctl bootstatus "$UDID" > /dev/null
# Show the window so a person can watch. The tests don't need it: a booted simulator runs headless.
open -b com.apple.iphonesimulator --args -CurrentDeviceUDID "$UDID" > /dev/null 2>&1 || true

# Reset app data so every run starts clean: stop the app and empty its data container.
# If the app isn't installed yet there is nothing to reset, and the test fixture reports it.
BUNDLE_ID="$(node -p "require('$REPO_ROOT/app.json').expo.ios.bundleIdentifier")"
xcrun simctl terminate "$UDID" "$BUNDLE_ID" > /dev/null 2>&1 || true
if DATA="$(xcrun simctl get_app_container "$UDID" "$BUNDLE_ID" data 2>/dev/null)"; then
  case "$DATA" in
    */CoreSimulator/Devices/"$UDID"/data/Containers/Data/Application/*)
      find "$DATA" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
      # Recreate the folders iOS gives every app. React Native writes its dev bundle to Library/Caches.
      mkdir -p "$DATA/Documents" "$DATA/Library/Caches" "$DATA/Library/Preferences" "$DATA/Library/Application Support" "$DATA/tmp"
      ;;
    *) echo "Unexpected data container path '$DATA'; not clearing it." >&2 ;;
  esac
fi

echo "Ready: simulator $UDID"
