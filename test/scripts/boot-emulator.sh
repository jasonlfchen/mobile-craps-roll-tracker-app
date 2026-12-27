#!/usr/bin/env bash
# Boot the emulator named in ANDROID_AVD_NAME in a clean state (a fresh Android start, no snapshot),
# unless it is already running.
# It clears the app's data and exits. It does not run tests: run-android.sh runs it before the tests
# and shuts the emulator down after them. Shared by the Mobilewright and
# WebdriverIO suites (test/mobilewright, test/wdio).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

# SDK lookup, the ANDROID_AVD_NAME check, find_serial and avd_pids (shared with stop-emulator.sh).
# shellcheck source=android-common.sh
source "$(dirname "$0")/android-common.sh"

# Wait up to $1 seconds for adb to list the AVD. Sets SERIAL on success.
wait_for_serial() {
  local tries=$(( $1 / 2 )) i
  for (( i = 0; i < tries; i++ )); do
    SERIAL="$(find_serial || true)"
    if [ -n "$SERIAL" ]; then return 0; fi
    sleep 2
  done
  return 1
}

BOOTED_HERE=0
SERIAL="$(find_serial || true)"
if [ -z "$SERIAL" ]; then
  if [ -n "$(avd_pids)" ]; then
    # Already running, but adb doesn't list it yet (still booting, or the adb connection dropped).
    # Never start a second instance of the same AVD: that shuts the first one down.
    echo "$ANDROID_AVD_NAME is already running. Waiting for adb to see it..."
    if ! wait_for_serial 30; then
      echo "Restarting the adb server so it re-scans emulators..."
      "$ADB" kill-server > /dev/null 2>&1 || true
      "$ADB" start-server > /dev/null 2>&1 || true
      if ! wait_for_serial 30; then
        echo "$ANDROID_AVD_NAME is running, but adb cannot see it. Quit that emulator window and rerun." >&2
        exit 1
      fi
    fi
  else
    LOG="$(mktemp -t "avd-${ANDROID_AVD_NAME}").log"
    echo "Starting $ANDROID_AVD_NAME (log: $LOG)..."
    BOOTED_HERE=1
    # -no-snapshot: start Android fresh, and save no snapshot on exit (the AVD's Quick Boot would
    # otherwise resume the state of the last session). App and data are kept: never -wipe-data,
    # which needs the user's permission. run-android.sh shuts the emulator down after the tests.
    nohup "$EMULATOR" -avd "$ANDROID_AVD_NAME" -no-snapshot > "$LOG" 2>&1 &
    disown
    if ! wait_for_serial 120; then
      echo "$ANDROID_AVD_NAME did not come online. See $LOG" >&2
      exit 1
    fi
  fi
fi

echo "Waiting for $ANDROID_AVD_NAME to finish booting..."
booted=0
for _ in $(seq 1 100); do
  if [ -n "$SERIAL" ] && [ "$("$ADB" -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; then
    booted=1
    break
  fi
  sleep 3
  SERIAL="$(find_serial || true)"
done
if [ "$booted" != 1 ]; then
  echo "$ANDROID_AVD_NAME did not finish booting." >&2
  exit 1
fi

# The serial can change while an emulator restarts (emulator-5554 -> emulator-5556). Require the
# device to answer on the same serial for five checks in a row before continuing.
stable=0
for _ in $(seq 1 60); do
  SERIAL="$(find_serial || true)"
  if [ -n "$SERIAL" ] && "$ADB" -s "$SERIAL" shell pm path android > /dev/null 2>&1; then
    stable=$(( stable + 1 ))
    if [ "$stable" -ge 5 ]; then break; fi
  else
    stable=0
  fi
  sleep 1
done
if [ "$stable" -lt 5 ]; then
  echo "$ANDROID_AVD_NAME is not stable on adb. Quit it, then rerun." >&2
  exit 1
fi

# A freshly booted emulator keeps working for a minute or two after sys.boot_completed (load average
# about 4 on 4 cores, falling below 1.5 after about 70 s). Tests started then can see the app draw late.
# So after a boot this script started, wait for the boot animation to stop, the launcher to have focus,
# and the 1-minute load average to drop below SETTLE_LOAD, for at most SETTLE_MAX_S seconds. An emulator
# that was already running is used as it is.
SETTLE_LOAD=1.5
SETTLE_MAX_S=180
if [ "$BOOTED_HERE" = 1 ]; then
  echo "Waiting for $ANDROID_AVD_NAME to settle (load below $SETTLE_LOAD, at most $SETTLE_MAX_S s)..."
  settle_start=$(date +%s)
  load=""
  while (( $(date +%s) - settle_start < SETTLE_MAX_S )); do
    anim="$("$ADB" -s "$SERIAL" shell getprop init.svc.bootanim 2>/dev/null | tr -d '\r')"
    focus="$(grep -m1 mCurrentFocus <<< "$("$ADB" -s "$SERIAL" shell dumpsys window 2>/dev/null)" || true)"
    load="$("$ADB" -s "$SERIAL" shell cat /proc/loadavg 2>/dev/null | cut -d' ' -f1)"
    if [ "$anim" = "stopped" ] && grep -qi launcher <<< "$focus" \
      && awk -v l="$load" -v t="$SETTLE_LOAD" 'BEGIN { exit !(l != "" && l < t) }'; then
      break
    fi
    sleep 5
  done
  echo "Settled in $(( $(date +%s) - settle_start )) s (load $load)."
fi

# The package id comes from app.json, so changing it there does not break this script.
PKG="$(node -p "require('$REPO_ROOT/app.json').expo.android.package")"

# Clear app data so every run starts clean. If the app isn't installed yet, there is nothing to
# clear, and the test fixture reports the missing install.
"$ADB" -s "$SERIAL" shell pm clear "$PKG" > /dev/null 2>&1 || true

echo "Ready: $ANDROID_AVD_NAME ($SERIAL)"
