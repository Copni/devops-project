#!/usr/bin/env bash
# Checks a deployed environment end to end, through its Ingress:
# health and version, readiness, frontend, ten links created then followed
# (a single 5xx fails the test), and /metrics kept internal.
# Usage: k8s/smoke-test.sh [base_url] [expected_version]
set -euo pipefail

BASE="${1:-http://localhost:8088}"
EXPECTED_VERSION="${2:-}"

fail() { echo "FAIL: $*" >&2; exit 1; }

# The Ingress controller can take a few seconds to route to new endpoints.
for _ in $(seq 1 30); do
  curl -sf -o /dev/null "$BASE/health" && break
  sleep 2
done

health=$(curl -sf "$BASE/health") || fail "/health unreachable"
echo "health: $health"
if [[ -n "$EXPECTED_VERSION" && "$health" != *"\"$EXPECTED_VERSION\""* ]]; then
  fail "running version is not $EXPECTED_VERSION"
fi

curl -sf -o /dev/null "$BASE/ready" || fail "/ready: database not reachable"

code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/")
[[ "$code" == 200 ]] || fail "frontend returned $code"

for i in $(seq 1 10); do
  target="https://example.com/smoke/$i"
  response=$(curl -s -w '\n%{http_code}' -X POST "$BASE/api/shorten" \
    -H "Content-Type: application/json" -d "{\"url\":\"$target\"}")
  [[ "${response##*$'\n'}" == 201 ]] || fail "create #$i returned ${response##*$'\n'}"
  code=$(sed -n 's/.*"code":"\([^"]*\)".*/\1/p' <<<"${response%$'\n'*}")
  redirect=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$BASE/$code")
  [[ "$redirect" == "302 $target" ]] || fail "redirect #$i: got '$redirect'"
done
echo "10 links created and followed"

code=$(curl -s -o /dev/null -w '%{http_code}' "$BASE/metrics")
[[ "$code" == 404 ]] || fail "/metrics is reachable through the Ingress ($code)"

echo "Smoke test passed"
