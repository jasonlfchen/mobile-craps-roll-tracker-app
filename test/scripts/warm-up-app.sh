#!/usr/bin/env bash
# Launch the app once on the emulator in ANDROID_AVD_NAME and wait for its first screen, so the first spec
# doesn't pay for Metro building the bundle and serving the fonts. run-android.sh runs it after the boot.
# Skips (exit 0) when Metro isn't answering on 8081; the tests' preflight check reports that. A warm-up
# that times out only warns: the tests still run.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=android-common.sh
source "$(dirname "$0")/android-common.sh"

if ! grep -q "packager-status:running" <<< "$(curl -s -m 2 http://localhost:8081/status || true)"; then
  echo "Warm-up skipped: Metro isn't running on 8081."
  exit 0
fi
SERIAL="$(find_serial || true)"
if [ -z "$SERIAL" ]; then
  echo "Warm-up skipped: $ANDROID_AVD_NAME isn't running."
  exit 0
fi

PKG="$(node -p "require('$REPO_ROOT/app.json').expo.android.package")"
echo "Warming up: launching $PKG and waiting for its first screen..."
START=$(date +%s)
"$ADB" -s "$SERIAL" shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 > /dev/null 2>&1 || true

ready=0
for _ in $(seq 1 90); do
  # The Sessions tab label is on the first screen once the JS has drawn.
  if grep -q 'text="Sessions"' <<< "$("$ADB" -s "$SERIAL" exec-out uiautomator dump /dev/tty 2> /dev/null)"; then
    ready=1
    break
  fi
  sleep 2
done
"$ADB" -s "$SERIAL" shell am force-stop "$PKG" > /dev/null 2>&1 || true

if [ "$ready" = 1 ]; then
  echo "Warm-up done in $(( $(date +%s) - START )) s."
else
  echo "Warm-up: no first screen after $(( $(date +%s) - START )) s; running the tests anyway." >&2
fi
