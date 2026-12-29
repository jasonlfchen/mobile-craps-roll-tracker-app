#!/usr/bin/env bash
# One line on the scheduled reports, for a new terminal window. It runs outside Hermes's scheduler, so it
# still works when the scheduler doesn't. It prints only its own words, never text from a report.
# Setup: harness/README.md, "Scheduled reports".
set -euo pipefail

OUTPUT="$(cd "$(dirname "$0")/.." && pwd)/cron/output"

# status <name> <job id> <days until overdue>
status() {
  local file newest=""
  # Hermes names each report by its time, so the last one is the newest.
  for file in "$OUTPUT/$2"/*.md; do
    if [ -f "$file" ]; then newest="$file"; fi
  done
  if [ -z "$newest" ]; then
    echo "$1 no report yet"
  elif [ -z "$(find "$newest" -mmin "-$(($3 * 24 * 60))")" ]; then
    echo "$1 OVERDUE, last $(LC_ALL=C date -r "$newest" '+%a %d %b')"
  elif [ "$(tail -n 1 "$newest")" = "End of report" ]; then
    echo "$1 $(LC_ALL=C date -r "$newest" '+%a %H:%M') ok"
  else
    echo "$1 $(LC_ALL=C date -r "$newest" '+%a %H:%M') FAILED"
  fi
}

echo "Harness reports: $(status security craps-security-check 5) | $(status digest craps-weekly-digest 8) | $(status flakes craps-flake-report 8)"
