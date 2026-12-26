#!/usr/bin/env bash
# Run a command with Metro serving the app on port 8081, e.g.
#   bash ../scripts/with-metro.sh wdio run ./wdio.conf.ts
# If Metro is already running on 8081 (yours, or another run's), it is used as is and left running.
# If 8081 is free, this starts its own Metro from the repo root, waits until it answers, runs the
# command, then stops only the Metro it started. It never stops or restarts a Metro it didn't start.
# If something other than Metro holds 8081, it stops without running the command.
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "Usage: with-metro.sh <command> [args...]" >&2
  exit 2
fi

REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PORT=8081

metro_running() {
  grep -q "packager-status:running" <<< "$(curl -s -m 2 "http://localhost:$PORT/status" 2>/dev/null || true)"
}

if metro_running; then
  echo "Using the Metro already running on $PORT."
  exec "$@"
fi
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN > /dev/null 2>&1; then
  echo "Port $PORT is in use by something other than Metro. Free it, or start Metro there (npm start)." >&2
  exit 1
fi

LOG="$(mktemp -t metro).log"
echo "Starting Metro on $PORT (log: $LOG)..."
# Job control puts Metro in its own process group, so stopping it also stops the processes it spawns.
set -m
(cd "$REPO_ROOT" && exec npx expo start --port "$PORT" < /dev/null > "$LOG" 2>&1) &
METRO_PID=$!
set +m

stop_metro() {
  if kill -0 "$METRO_PID" 2>/dev/null; then
    echo "Stopping the Metro this script started (pid $METRO_PID)."
    kill -- "-$METRO_PID" 2>/dev/null || kill "$METRO_PID" 2>/dev/null || true
  fi
}
trap stop_metro EXIT
trap 'exit 130' INT TERM

for _ in $(seq 1 60); do
  if metro_running; then break; fi
  if ! kill -0 "$METRO_PID" 2>/dev/null; then
    echo "Metro exited before it was ready. See $LOG" >&2
    exit 1
  fi
  sleep 1
done
if ! metro_running; then
  echo "Metro did not answer on $PORT within 60 s. See $LOG" >&2
  exit 1
fi

"$@"
