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
# The debug build loads its bundle from localhost:8081 on the device; forward that to the runner.
adb reverse tcp:8081 tcp:8081

# The first launch bundles the app (about 20 s on the runner), longer than a test waits. A plain
# request to Metro doesn't help: the app asks for the bundle with its own query, so launch the app.
echo "Launching $PACKAGE once so Metro bundles it..."
adb shell monkey -p "$PACKAGE" -c android.intent.category.LAUNCHER 1 > /dev/null
for _ in $(seq 1 60); do
  if adb shell uiautomator dump /sdcard/ui.xml > /dev/null 2>&1 &&
    grep -q 'text="Sessions"' <<< "$(adb shell cat /sdcard/ui.xml)"; then
    echo "App is up."
    break
  fi
  sleep 3
done
adb shell am force-stop "$PACKAGE"

cd "$PKG_DIR"
npm test
