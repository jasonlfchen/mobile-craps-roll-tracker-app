#!/usr/bin/env bash
# Shut down the emulator named in ANDROID_AVD_NAME, so the next test run boots it fresh
# (boot-emulator.sh starts it with -no-snapshot). run-android.sh calls it after the tests.
# It only touches that AVD: never another emulator (such as one kept for manual testing) or a
# simulator. It does nothing when the emulator isn't running. It never wipes data.
set -euo pipefail

# shellcheck source=android-common.sh
source "$(dirname "$0")/android-common.sh"

# Wait up to $1 seconds for this AVD's emulator processes to exit.
wait_for_exit() {
  local i
  for (( i = 0; i < $1; i++ )); do
    if [ -z "$(avd_pids)" ]; then return 0; fi
    sleep 1
  done
  return 1
}

if [ -z "$(avd_pids)" ]; then
  echo "$ANDROID_AVD_NAME is not running."
  exit 0
fi

echo "Shutting down $ANDROID_AVD_NAME..."
SERIAL="$(find_serial || true)"
if [ -n "$SERIAL" ]; then
  "$ADB" -s "$SERIAL" emu kill > /dev/null 2>&1 || true
fi
if wait_for_exit 60; then
  echo "Stopped $ANDROID_AVD_NAME."
  exit 0
fi

# The console didn't answer, or adb can't see the emulator: stop this AVD's processes only.
echo "$ANDROID_AVD_NAME is still running. Sending SIGTERM to its emulator processes..."
# shellcheck disable=SC2046 # one PID per word
kill $(avd_pids) 2> /dev/null || true
if wait_for_exit 30; then
  echo "Stopped $ANDROID_AVD_NAME."
  exit 0
fi
echo "$ANDROID_AVD_NAME did not shut down. Quit its window, then rerun." >&2
exit 1
