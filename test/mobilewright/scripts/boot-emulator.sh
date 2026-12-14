#!/usr/bin/env bash
# Boot the emulator named in ANDROID_AVD_NAME in a clean state, unless it is already running.
# It clears the app's data and exits. It does not run tests: chain it in package.json with `&&`,
# e.g. "bash scripts/boot-emulator.sh && mobilewright test".
set -euo pipefail

PKG_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$PKG_DIR/../.." && pwd)"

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
if ! "$EMULATOR" -list-avds | grep -Fxq "$ANDROID_AVD_NAME"; then
  echo "No emulator named '$ANDROID_AVD_NAME' exists." >&2
  list_avds
  exit 1
fi

# Find the running emulator whose AVD name matches. Match on the AVD name, not the serial,
# because the serial (emulator-5554, emulator-5556, ...) depends on boot order.
find_serial() {
  local serial
  for serial in $("$ADB" devices | awk '/^emulator-[0-9]+[[:space:]]+device$/ {print $1}'); do
    if [ "$("$ADB" -s "$serial" emu avd name 2>/dev/null | head -1 | tr -d '\r')" = "$ANDROID_AVD_NAME" ]; then
      echo "$serial"
      return 0
    fi
  done
  return 1
}

SERIAL="$(find_serial || true)"
if [ -z "$SERIAL" ]; then
  LOG="$(mktemp -t "avd-${ANDROID_AVD_NAME}").log"
  echo "Starting $ANDROID_AVD_NAME (log: $LOG)..."
  # Plain boot, no -wipe-data: a full wipe needs the user's permission.
  nohup "$EMULATOR" -avd "$ANDROID_AVD_NAME" > "$LOG" 2>&1 &
  disown

  for _ in $(seq 1 60); do
    SERIAL="$(find_serial || true)"
    if [ -n "$SERIAL" ]; then break; fi
    sleep 2
  done
  if [ -z "$SERIAL" ]; then
    echo "$ANDROID_AVD_NAME did not come online. See $LOG" >&2
    exit 1
  fi

  echo "Waiting for $ANDROID_AVD_NAME to finish booting..."
  for _ in $(seq 1 100); do
    if [ "$("$ADB" -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]; then
      break
    fi
    sleep 3
  done
  if [ "$("$ADB" -s "$SERIAL" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" != "1" ]; then
    echo "$ANDROID_AVD_NAME did not finish booting. See $LOG" >&2
    exit 1
  fi
fi

# The package id comes from app.json, so changing it there does not break this script.
PKG="$(node -p "require('$REPO_ROOT/app.json').expo.android.package")"

# Clear app data so every run starts clean. If the app isn't installed yet, there is nothing to
# clear, and the test fixture reports the missing install.
"$ADB" -s "$SERIAL" shell pm clear "$PKG" > /dev/null 2>&1 || true

echo "Ready: $ANDROID_AVD_NAME ($SERIAL)"
