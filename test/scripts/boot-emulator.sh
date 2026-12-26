#!/usr/bin/env bash
# Boot the emulator named in ANDROID_AVD_NAME in a clean state, unless it is already running.
# It clears the app's data and exits. It does not run tests: chain it in package.json with `&&`,
# e.g. "bash ../scripts/boot-emulator.sh && mobilewright test". Shared by the Mobilewright and
# WebdriverIO suites (test/mobilewright, test/wdio).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

if [ -z "${ANDROID_HOME:-}" ] && [ -n "${ANDROID_SDK_ROOT:-}" ]; then
  ANDROID_HOME="$ANDROID_SDK_ROOT"
fi
if [ -z "${ANDROID_HOME:-}" ]; then
  for candidate in "$HOME/Library/Android/Sdk" "$HOME/Android/Sdk"; do
    if [ -d "$candidate" ]; then ANDROID_HOME="$candidate"; break; fi
  done
fi
EMULATOR="${ANDROID_HOME:-}/emulator/emulator"
ADB="${ANDROID_HOME:-}/platform-tools/adb"
if [ ! -x "$EMULATOR" ] || [ ! -x "$ADB" ]; then
  echo "Android SDK not found. Set ANDROID_HOME to your SDK folder." >&2
  exit 1
fi

list_avds() {
  echo "Available emulators (AVD names):" >&2
  "$EMULATOR" -list-avds | sed 's/^/  /' >&2
}

if [ -z "${ANDROID_AVD_NAME:-}" ]; then
  echo "ANDROID_AVD_NAME is not set. Choose the emulator to test on, then export it" >&2
  echo "(in the terminal, or in ~/.zshrc to keep it):" >&2
  echo '  export ANDROID_AVD_NAME="<one of the names below>"' >&2
  list_avds
  exit 1
fi
if ! grep -Fxq "$ANDROID_AVD_NAME" <<< "$("$EMULATOR" -list-avds)"; then
  echo "No emulator named '$ANDROID_AVD_NAME' exists." >&2
  list_avds
  exit 1
fi

# Find the running emulator whose AVD name matches. Match on the AVD name, not the serial,
# because the serial (emulator-5554, emulator-5556, ...) depends on boot order.
find_serial() {
  local serial name
  for serial in $("$ADB" devices | awk '/^emulator-[0-9]+[[:space:]]+device$/ {print $1}'); do
    name="$("$ADB" -s "$serial" emu avd name 2>/dev/null | head -1 | tr -d '\r')"
    # `adb emu` can return nothing even when the console works; the device reports the same name.
    if [ -z "$name" ]; then
      name="$("$ADB" -s "$serial" shell getprop ro.boot.qemu.avd_name 2>/dev/null | tr -d '\r')"
    fi
    if [ "$name" = "$ANDROID_AVD_NAME" ]; then
      echo "$serial"
      return 0
    fi
  done
  return 1
}

# PIDs of running emulator processes for this AVD. Anchored so Pixel_9_API_35 does not match
# Pixel_9_API_35_2 or Pixel_9_Pro_API_35.
avd_pids() {
  pgrep -f -- "-avd ${ANDROID_AVD_NAME}( |\$)" || true
}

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
    # Plain boot, no -wipe-data: a full wipe needs the user's permission.
    nohup "$EMULATOR" -avd "$ANDROID_AVD_NAME" > "$LOG" 2>&1 &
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

# The package id comes from app.json, so changing it there does not break this script.
PKG="$(node -p "require('$REPO_ROOT/app.json').expo.android.package")"

# Clear app data so every run starts clean. If the app isn't installed yet, there is nothing to
# clear, and the test fixture reports the missing install.
"$ADB" -s "$SERIAL" shell pm clear "$PKG" > /dev/null 2>&1 || true

echo "Ready: $ANDROID_AVD_NAME ($SERIAL)"
