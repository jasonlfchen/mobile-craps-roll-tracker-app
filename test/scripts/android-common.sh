# shellcheck shell=bash
# Shared by boot-emulator.sh and stop-emulator.sh: finds the Android SDK, checks ANDROID_AVD_NAME and
# defines find_serial and avd_pids. Source it, don't run it:
#   source "$(dirname "$0")/android-common.sh"
# Sets EMULATOR and ADB. Exits if the SDK or the AVD is missing.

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
