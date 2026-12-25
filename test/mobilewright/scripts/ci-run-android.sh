#!/usr/bin/env bash
# CI only: runs inside reactivecircus/android-emulator-runner once the emulator has booted.
# Installs the debug APK, points the app at Metro (already running on the runner's port 8081),
# launches the app once so Metro bundles it before the first test, and runs every spec.
# Locally, use `npm run test:android` instead.
set -euo pipefail

PKG_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$PKG_DIR/../.." && pwd)"
APK="$REPO_ROOT/android/app/build/outputs/apk/debug/app-debug.apk"
PACKAGE="$(node -p "require('$REPO_ROOT/app.json').expo.android.package")"

adb install -r "$APK"
# The software-rendered emulator is slow enough that system apps (e.g. Pixel Launcher) sometimes
# hit "isn't responding". That dialog covers the app, and the accessibility tree then shows only the
# dialog, so every spec fails. Hide crash and ANR dialogs, and close any already showing.
adb shell settings put global hide_error_dialogs 1
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null
# The debug build loads its bundle from localhost:8081 on the device; forward that to the runner.
adb reverse tcp:8081 tcp:8081

# The first launch bundles the app (about 20 s on the runner), longer than a test waits. A plain
# request to Metro doesn't help: the app asks for the bundle with its own query, so launch the app.
echo "Launching $PACKAGE once so Metro bundles it..."
adb shell monkey -p "$PACKAGE" -c android.intent.category.LAUNCHER 1 > /dev/null
up=0
for _ in $(seq 1 60); do
  if adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 &&
    grep -q 'text="Sessions"' <<< "$(adb shell cat /sdcard/ui.xml)"; then
    echo "App is up."
    up=1
    break
  fi
  sleep 3
done
if [ "$up" != 1 ]; then
  echo "::warning::The app's Sessions screen didn't appear during warm-up; the specs may fail."
fi
adb shell am force-stop "$PACKAGE"
adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS > /dev/null

cd "$PKG_DIR"
npm test
