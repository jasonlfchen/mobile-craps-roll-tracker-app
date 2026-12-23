#!/usr/bin/env bash
# CI only: runs inside reactivecircus/android-emulator-runner once the emulator has booted.
# Installs the debug APK, points the app at Metro (already running on the runner's port 8081),
# warms the bundle so the first test doesn't time out on it, and runs every spec.
# Locally, use `npm run test:android` instead.
set -euo pipefail

PKG_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$PKG_DIR/../.." && pwd)"
APK="$REPO_ROOT/android/app/build/outputs/apk/debug/app-debug.apk"

adb install -r "$APK"
# The debug build loads its bundle from localhost:8081 on the device; forward that to the runner.
adb reverse tcp:8081 tcp:8081

echo "Warming the Android bundle..."
curl -sf --max-time 600 -o /dev/null \
  "http://localhost:8081/node_modules/expo-router/entry.bundle?platform=android&dev=true&minify=false"

cd "$PKG_DIR"
npm test
