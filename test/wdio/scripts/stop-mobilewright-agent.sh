#!/usr/bin/env bash
# Stop Mobilewright's on-device agent on the emulator in ANDROID_AVD_NAME, if it is running.
# After a Mobilewright run the agent (app_process ... com.mobilenext.mobilecli.DeviceServer) keeps
# UiAutomation for up to 30 idle minutes, and Appium then fails with "UiAutomation not connected".
# Run it after ../scripts/boot-emulator.sh; any arguments are run as a command afterwards. It does
# nothing when the agent isn't running, and it only touches the test emulator. Never run it while a
# Mobilewright run is in progress.
set -euo pipefail

AGENT="com.mobilenext.mobilecli.DeviceServer"

if [ -z "${ANDROID_HOME:-}" ] && [ -n "${ANDROID_SDK_ROOT:-}" ]; then
  ANDROID_HOME="$ANDROID_SDK_ROOT"
fi
if [ -z "${ANDROID_HOME:-}" ]; then
  for candidate in "$HOME/Library/Android/Sdk" "$HOME/Android/Sdk"; do
    if [ -d "$candidate" ]; then ANDROID_HOME="$candidate"; break; fi
  done
fi
ADB="${ANDROID_HOME:-}/platform-tools/adb"
if [ ! -x "$ADB" ]; then
  echo "Android SDK not found. Set ANDROID_HOME to your SDK folder." >&2
  exit 1
fi
if [ -z "${ANDROID_AVD_NAME:-}" ]; then
  echo "ANDROID_AVD_NAME is not set." >&2
  exit 1
fi

stop_agent() {
  # The emulator running ANDROID_AVD_NAME, matched by AVD name as in boot-emulator.sh.
  SERIAL=""
  for serial in $("$ADB" devices | awk '/^emulator-[0-9]+[[:space:]]+device$/ {print $1}'); do
    name="$("$ADB" -s "$serial" shell getprop ro.boot.qemu.avd_name 2>/dev/null | tr -d '\r')"
    if [ "$name" = "$ANDROID_AVD_NAME" ]; then SERIAL="$serial"; break; fi
  done
  if [ -z "$SERIAL" ]; then
    echo "$ANDROID_AVD_NAME is not running; nothing to stop."
    return 0
  fi

  PIDS="$("$ADB" -s "$SERIAL" shell "pgrep -f $AGENT" 2>/dev/null | tr -d '\r' || true)"
  if [ -z "$PIDS" ]; then
    echo "No Mobilewright agent on $ANDROID_AVD_NAME ($SERIAL)."
    return 0
  fi

  echo "Stopping the Mobilewright agent on $ANDROID_AVD_NAME ($SERIAL), pid $(echo "$PIDS" | tr '\n' ' ')"
  for pid in $PIDS; do
    "$ADB" -s "$SERIAL" shell kill "$pid" > /dev/null 2>&1 || true
  done

  # Wait up to 5 s for it to exit, so UiAutomation is free when Appium starts.
  for _ in $(seq 1 10); do
    if [ -z "$("$ADB" -s "$SERIAL" shell "pgrep -f $AGENT" 2>/dev/null | tr -d '\r' || true)" ]; then
      return 0
    fi
    sleep 0.5
  done
  echo "The Mobilewright agent is still running on $SERIAL; Appium may fail to start." >&2
}

stop_agent
# Optional: run a command next, e.g. `stop-mobilewright-agent.sh bash ../scripts/with-metro.sh wdio run ...`.
if [ "$#" -gt 0 ]; then
  exec "$@"
fi
