#!/usr/bin/env bash
# One line on the scheduled reports, for a new terminal window. It runs outside Hermes's scheduler, so it
# still works when the scheduler doesn't. It prints only its own words, never text from a report.
# Setup: harness/README.md, "Scheduled reports".
set -euo pipefail

OUTPUT="$(cd "$(dirname "$0")/.." && pwd)/cron/output"

# status <name> <job id> <days until overdue>
status() {
  local file count result newest=""
  # Hermes names each report by its time, so the last one is the newest.
  for file in "$OUTPUT/$2"/*.md; do
    if [ -f "$file" ]; then newest="$file"; fi
  done
  if [ -z "$newest" ]; then
    echo "$1 no report yet"
  elif [ -z "$(find "$newest" -mmin "-$(($3 * 24 * 60))")" ]; then
    echo "$1 OVERDUE, last $(LC_ALL=C date -r "$newest" '+%a %d %b')"
  else
    result=FAILED
    if [ "$(tail -n 1 "$newest")" = "End of report" ]; then result=ok; fi
    # The security check starts a line like this for each alert that needs a look. grep fails if there is none.
    count="$(LC_ALL=C grep -c '^  TO CHECK: ' "$newest" || true)"
    if [ "${count:-0}" -gt 0 ]; then result="$result, $count to check"; fi
    echo "$1 $(LC_ALL=C date -r "$newest" '+%a %H:%M') $result"
  fi
}

echo "Harness reports: $(status security craps-security-check 5) | $(status digest craps-weekly-digest 8) | $(status flakes craps-flake-report 8)"
