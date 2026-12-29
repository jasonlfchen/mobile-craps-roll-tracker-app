#!/usr/bin/env bash
# Install Mobilewright's on-device agent (DeviceKit, the helper app that reads and taps the screen)
# on the simulator in IOS_SIMULATOR_NAME, start it, and check that it sees our app in front after a
# cold start. ci-run-ios.sh runs it right before the specs. The simulator must be booted, with the
# app installed.
#
# Each round does what the first spec's setup does: close the app, ask the agent what is in front,
# launch the app and ask again. With the app already open the check proves too little, because a
# launch then only brings it forward (#11). Two rounds in a row must work, so that one lucky start
# isn't enough.
#
# The rounds are setup, not test retries: mobilecli gives the agent 20 s to answer and then stops it,
# which a new simulator on a slow runner can exceed. Every failed round is printed, with the agent's
# and the app's logs in ios-launch/agent-round-N.log. If two in a row never work, this exits 1 and also
# leaves a screenshot and mobilecli's daemon.log there.
# It never touches the simulator in IOS_MANUAL_NAME (kept for manual testing).
set -euo pipefail

PKG_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_ROOT="$(cd "$PKG_DIR/../.." && pwd)"
# The version Mobilewright itself uses, so the specs find the same agent and background process.
MOBILECLI="$PKG_DIR/node_modules/.bin/mobilecli"
RESULTS_DIR="$REPO_ROOT/ios-launch"
ROUNDS=5
GOOD_ROUNDS=2    # how many must work in a row
FRONT_TIMEOUT=20 # seconds for our app to come to the front after a launch

# Limits in seconds for one command, because mobilecli waits for its daemon without a limit. Each is
# above the slowest CI time seen for its step (#11), so that a slow start isn't cut off. If all of
# them run out, the script takes about 30 minutes of the job's 90.
INSTALL_LIMIT=180 # the install took up to about 66 s, and the whole first device setup up to 154 s
CLOSE_LIMIT=30
RUNNING_LIMIT=5
START_LIMIT=120   # setups that worked were done at most 80 s after the install, this start included
LAUNCH_LIMIT=60   # Mobilewright's whole launch step took up to 20 s
POLL_LIMIT=30     # the agent has just answered; if it stopped since, the next round starts it again
LOG_LIMIT=60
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
term_first=0 # 1 while the running command needs SIGTERM before SIGKILL

# SIGKILL, because mobilecli answers SIGTERM by waiting up to 60 s more for its daemon. The whole
# group, because node_modules/.bin/mobilecli is only a launcher, and the real binary would live on.
# The daemon, which the specs reuse, runs in its own session, so this doesn't reach it.
# `simctl spawn` is the exception: only SIGTERM also stops the process it started in the simulator.
kill_command() {
  if [ -z "$pid" ]; then return 0; fi
  if [ "$term_first" = 1 ]; then
    kill -TERM -- "-$pid" 2> /dev/null || true
    sleep 2
  fi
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

# Returns 0 only if mobilecli succeeded, and its whole output is one "ok" answer that names our app.
# Returns 1 if that answer names another app, which it puts in $front. Returns 2, with the reason in
# $error, if the call failed or the answer is anything else.
app_in_front() {
  run_limited "$POLL_LIMIT" "$MOBILECLI" apps foreground --device "$IOS_SIMULATOR_NAME" || return 2
  if jq -es --arg app "$BUNDLE_ID" 'length == 1 and .[0].status == "ok" and .[0].data.packageName == $app' \
    "$OUTPUT_DIR/out" > /dev/null 2>&1; then
    return 0
  fi
  if front="$(jq -ers 'select(length == 1 and .[0].status == "ok") | .[0].data.packageName |
    select(type == "string" and length > 0)' "$OUTPUT_DIR/out" 2> /dev/null)"; then
    return 1
  fi
  error="unexpected answer: $(cat "$OUTPUT_DIR/out")"
  return 2
}

# Runs one round and prints the seconds each step took. Returns 0 once our app is in front after a
# cold start. Otherwise prints why the round failed and returns 1.
try_round() {
  local name="Round $1 of $ROUNDS" start=$SECONDS answer running close_error
  if ! run_limited "$CLOSE_LIMIT" xcrun simctl terminate "$IOS_SIMULATOR_NAME" "$BUNDLE_ID"; then
    # This also fails when the app wasn't running, with a text that could differ between Xcode
    # versions. So look for the app's process on the Mac instead: pgrep exits 1 if there is none.
    close_error="$error"
    running=0
    run_limited "$RUNNING_LIMIT" pgrep -f "/$IOS_SIMULATOR_NAME/.*/crapsrolltracker[.]app/" || running=$?
    if [ "$running" != 1 ]; then
      if [ "$running" = 0 ]; then error="it is still running"; fi
      echo "$name: the app did not close after $((SECONDS - start)) s: $close_error (then checked: $error)"
      return 1
    fi
  fi
  echo "$name: the app was closed after $((SECONDS - start)) s."

  # Asking for the foreground app starts the agent if it isn't running. Mobilewright also does this
  # before it launches the app, because a starting agent would push the app to the back.
  start=$SECONDS
  if ! run_limited "$START_LIMIT" "$MOBILECLI" apps foreground --device "$IOS_SIMULATOR_NAME"; then
    echo "$name: the agent did not answer after $((SECONDS - start)) s: $error"
    return 1
  fi
  echo "$name: the agent answered after $((SECONDS - start)) s."

  start=$SECONDS
  if ! run_limited "$LAUNCH_LIMIT" "$MOBILECLI" apps launch "$BUNDLE_ID" --device "$IOS_SIMULATOR_NAME"; then
    echo "$name: the app did not launch after $((SECONDS - start)) s: $error"
    return 1
  fi
  echo "$name: the app launched after $((SECONDS - start)) s."

  # As in Mobilewright: if another app is in front it asks again, but a failed call ends the launch at
  # once. Asking again after a failed call would hide the failure that broke the first spec (#11).
  start=$SECONDS
  while :; do
    answer=0
    app_in_front || answer=$?
    if [ "$answer" = 0 ]; then
      echo "$name: the app was in front after $((SECONDS - start)) s."
      return 0
    fi
    if [ "$answer" = 2 ]; then
      echo "$name: the agent did not say what is in front after $((SECONDS - start)) s: $error"
      return 1
    fi
    if [ $((SECONDS - start)) -ge "$FRONT_TIMEOUT" ]; then break; fi
    sleep 1
  done
  echo "$name: $BUNDLE_ID was not in front after $((SECONDS - start)) s. In front: $front"
  return 1
}

# Saves what the agent and the app logged in the last 2 minutes, to show which of them was slow (#11).
# A log that can't be saved is reported, and doesn't fail anything.
save_round_log() {
  local log="agent-round-$1.log"
  mkdir -p "$RESULTS_DIR" || return 0
  term_first=1
  run_limited "$LOG_LIMIT" xcrun simctl spawn "$IOS_SIMULATOR_NAME" log show --last 2m --style compact \
    --predicate 'process == "devicekit-iosUITests-Runner" OR process == "crapsrolltracker"' ||
    echo "ios-launch/$log is missing or incomplete: $error" >&2
  term_first=0
  cp "$OUTPUT_DIR/out" "$RESULTS_DIR/$log" || true
}

save_diagnostics() {
  mkdir -p "$RESULTS_DIR"
  cp "${MOBILECLI_HOME:-$HOME/.mobilecli}/daemon.log" "$RESULTS_DIR/mobilecli-daemon.log" || true
  run_limited "$SCREENSHOT_LIMIT" xcrun simctl io "$IOS_SIMULATOR_NAME" screenshot "$RESULTS_DIR/ios-agent.png" ||
    echo "No screenshot: $error" >&2
  echo "See ios-launch/ (a screenshot, mobilecli's daemon.log and a log per failed round) in the job artifact." >&2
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
good=0
for round in $(seq 1 "$ROUNDS"); do
  if try_round "$round"; then
    good=$((good + 1))
  else
    good=0
    save_round_log "$round"
  fi
  if [ "$good" = "$GOOD_ROUNDS" ]; then
    echo "Agent ready: $good cold starts in a row (round $round, $((SECONDS - rounds_start)) s, install: $install_time s)"
    exit 0
  fi
done

echo "The test agent never had $GOOD_ROUNDS good rounds in a row in $ROUNDS rounds, $((SECONDS - rounds_start)) s (install: $install_time s)." >&2
save_diagnostics
exit 1
