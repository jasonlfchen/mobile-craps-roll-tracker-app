#!/usr/bin/env bash
# Run a test command on the emulator in ANDROID_AVD_NAME, from a fresh boot to a shutdown:
#   bash ../scripts/run-android.sh mobilewright test [args...]
# Boots the emulator if it isn't running (boot-emulator.sh: fresh Android start, waits for it to settle,
# app data cleared), launches the app once so Metro has the bundle ready (warm-up-app.sh; skipped when
# Metro isn't up yet, as in wdio, which starts its own), runs the command, then always shuts the emulator
# down (stop-emulator.sh), even if the tests fail or are interrupted. Exits with the command's exit code.
# A long-running emulator slows down and drops taps, so every test session starts on a restarted one.
# Shared by test/mobilewright and test/wdio (their `npm run test:android`); arguments after `--` reach
# the end of the command.
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "Usage: run-android.sh <command> [args...]" >&2
  exit 2
fi

SCRIPTS="$(cd "$(dirname "$0")" && pwd)"

stop() {
  local status=$?
  bash "$SCRIPTS/stop-emulator.sh" || true
  exit "$status"
}
trap stop EXIT
trap 'exit 130' INT TERM

bash "$SCRIPTS/boot-emulator.sh"
bash "$SCRIPTS/warm-up-app.sh"
"$@"
