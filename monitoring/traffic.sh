#!/usr/bin/env bash
# Generates realistic traffic through the Ingress so the dashboard and the
# alerts have data: creates links, follows them, and asks for unknown codes.
# Usage: monitoring/traffic.sh [base_url] [duration_seconds]
set -uo pipefail

BASE="${1:-http://localhost:8088}"
END=$((SECONDS + ${2:-600}))
codes=()

while (( SECONDS < END )); do
  code=$(curl -s -X POST "$BASE/api/shorten" -H "Content-Type: application/json" \
    -d "{\"url\":\"https://example.com/$RANDOM\"}" | sed -n 's/.*"code":"\([^"]*\)".*/\1/p')
  [[ -n "$code" ]] && codes+=("$code")
  for _ in 1 2 3; do
    (( ${#codes[@]} )) && curl -s -o /dev/null "$BASE/${codes[RANDOM % ${#codes[@]}]}"
  done
  (( ${#codes[@]} )) && curl -s -o /dev/null "$BASE/api/links/${codes[RANDOM % ${#codes[@]}]}"
  curl -s -o /dev/null "$BASE/nope$RANDOM"   # 404: client error, not counted in the SLO
  sleep 0.2
done
