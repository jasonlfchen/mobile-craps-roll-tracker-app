#!/usr/bin/env bash
# Install Mobilewright's on-device agent (DeviceKit, the helper app that reads and taps the screen)
# on the simulator in IOS_SIMULATOR_NAME, start it, and check that it sees our app in front.
# ci-run-ios.sh runs it before the specs. The simulator must be booted, with the app installed.
#
# The rounds below are setup, not test retries: mobilecli gives the agent 20 s to answer and then
# stops it, which a new simulator on a slow runner can exceed. Every failed round is printed, and if
# no round works this exits 1 and leaves a screenshot and mobilecli's daemon.log in ios-launch/.
# It never touches the simulator in IOS_MANUAL_NAME (kept for manual testing).
set -euo pipefail

PKG_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$PKG_DIR/../.." && pwd)"
# The version Mobilewright itself uses, so the specs find the same agent and background process.
MOBILECLI="$PKG_DIR/node_modules/.bin/mobilecli"
RESULTS_DIR="$REPO_ROOT/ios-launch"
ROUNDS=5
FRONT_TIMEOUT=20 # seconds for our app to come to the front after a launch

# Limits in seconds for one command, because mobilecli waits for its daemon without a limit. Each is
# above the slowest CI time seen for its step (#11), so that a slow start isn't cut off. If all of
# them run out, the script takes about 23 minutes of the job's 90.
INSTALL_LIMIT=180 # the install took up to about 66 s, and the whole first device setup up to 154 s
START_LIMIT=120   # setups that worked were done at most 80 s after the install, this start included
LAUNCH_LIMIT=60   # Mobilewright's whole launch step took up to 20 s
POLL_LIMIT=30     # the agent has just answered; if it stopped since, the next round starts it again
SCREENSHOT_LIMIT=30

if [ -z "${IOS_SIMULATOR_NAME:-}" ]; then
  echo "IOS_SIMULATOR_NAME is not set. Set it to the UDID of the simulator to test on." >&2
  exit 1
fi
if [ "$IOS_SIMULATOR_NAME" = "${IOS_MANUAL_NAME:-}" ]; then
  echo "IOS_SIMULATOR_NAME is the manual-testing simulator (IOS_MANUAL_NAME). Use a separate one." >&2
  exit 1
fi
BUNDLE_ID="$(node -p "require('$REPO_ROOT/app.json').expo.ios.bundleIdentifier")"

OUTPUT_DIR="$(mktemp -d)"
pid=""   # the running command, which leads its own process group
error="" # why the last command failed
front="" # what was in front, when it wasn't our app

# SIGKILL, because mobilecli answers SIGTERM by waiting up to 60 s more for its daemon. The whole
# group, because node_modules/.bin/mobilecli is only a launcher, and the real binary would live on.
# The daemon, which the specs reuse, runs in its own session, so this doesn't reach it.
kill_command() {
  if [ -z "$pid" ]; then return 0; fi
  kill -KILL -- "-$pid" 2> /dev/null || true
  wait "$pid" 2> /dev/null || true
  pid=""
}
trap 'kill_command; rm -f "$OUTPUT_DIR/out" "$OUTPUT_DIR/err"; rmdir "$OUTPUT_DIR"' EXIT
trap 'exit 130' INT TERM

# run_limited <seconds> <command...>: returns the command's exit status, or 124 if it was stopped at
# the limit. Its output is in $OUTPUT_DIR/out, and on failure the reason is in $error. This needs only
# bash, because the runner's macOS may have no `timeout`. set -m gives the command its own group.
run_limited() {
  local limit="$1" start=$SECONDS status=0
  shift
  set -m
  "$@" < /dev/null > "$OUTPUT_DIR/out" 2> "$OUTPUT_DIR/err" &
  pid=$!
  set +m
  while kill -0 "$pid" 2> /dev/null; do
    if [ $((SECONDS - start)) -ge "$limit" ]; then
      kill_command
      error="timed out and was stopped (limit: $limit s)"
      return 124
    fi
    sleep 0.2
  done
  wait "$pid" 2> /dev/null || status=$?
  pid=""
  error="$(cat "$OUTPUT_DIR/err")"
  error="${error:-exit status $status}"
  return "$status"
}

# Succeeds only if mobilecli did, and its whole output is one "ok" answer that names our app.
# Otherwise puts what it said in $front.
app_in_front() {
  if ! run_limited "$POLL_LIMIT" "$MOBILECLI" apps foreground --device "$IOS_SIMULATOR_NAME"; then
    front="unknown, the check failed: $error"
    return 1
  fi
  if jq -es --arg app "$BUNDLE_ID" 'length == 1 and .[0].status == "ok" and .[0].data.packageName == $app' \
    "$OUTPUT_DIR/out" > /dev/null 2>&1; then
    return 0
  fi
  front="$(jq -ers 'select(length == 1 and .[0].status == "ok") | .[0].data.packageName' \
    "$OUTPUT_DIR/out" 2> /dev/null)" || front="unknown, unexpected answer: $(cat "$OUTPUT_DIR/out")"
  return 1
}

# Runs one round. Prints why it failed and returns 1, or returns 0 once our app is in front.
try_round() {
  local round="$1" start=$SECONDS deadline
  # Asking for the foreground app starts the agent if it isn't running.
  if ! run_limited "$START_LIMIT" "$MOBILECLI" apps foreground --device "$IOS_SIMULATOR_NAME"; then
    echo "Round $round of $ROUNDS: the agent did not start after $((SECONDS - start)) s: $error"
    return 1
  fi
  echo "Round $round of $ROUNDS: the agent answered after $((SECONDS - start)) s."

  # Starting the agent can leave it in front of our app, so bring the app back and check.
  if ! run_limited "$LAUNCH_LIMIT" "$MOBILECLI" apps launch "$BUNDLE_ID" --device "$IOS_SIMULATOR_NAME"; then
    echo "Round $round of $ROUNDS: the app did not launch after $((SECONDS - start)) s: $error"
    return 1
  fi
  deadline=$((SECONDS + FRONT_TIMEOUT))
  while :; do
    if app_in_front; then return 0; fi
    if [ "$SECONDS" -ge "$deadline" ]; then break; fi
    sleep 1
  done
  echo "Round $round of $ROUNDS: $BUNDLE_ID was not in front after $((SECONDS - start)) s. In front: $front"
  return 1
}

save_diagnostics() {
  mkdir -p "$RESULTS_DIR"
  cp "${MOBILECLI_HOME:-$HOME/.mobilecli}/daemon.log" "$RESULTS_DIR/mobilecli-daemon.log" || true
  run_limited "$SCREENSHOT_LIMIT" xcrun simctl io "$IOS_SIMULATOR_NAME" screenshot "$RESULTS_DIR/ios-agent.png" ||
    echo "No screenshot: $error" >&2
  echo "See ios-launch/ (a screenshot and mobilecli's daemon.log) in the job artifact." >&2
}

echo "Installing the test agent..."
install_start=$SECONDS
if ! run_limited "$INSTALL_LIMIT" "$MOBILECLI" agent install --device "$IOS_SIMULATOR_NAME"; then
  echo "The test agent did not install after $((SECONDS - install_start)) s: $error" >&2
  save_diagnostics
  exit 1
fi
install_time=$((SECONDS - install_start))

rounds_start=$SECONDS
for round in $(seq 1 "$ROUNDS"); do
  if try_round "$round"; then
    echo "Agent ready: round $round, $((SECONDS - rounds_start)) s (install: $install_time s)"
    exit 0
  fi
done

echo "The test agent was not ready after $ROUNDS rounds, $((SECONDS - rounds_start)) s (install: $install_time s)." >&2
save_diagnostics
exit 1
