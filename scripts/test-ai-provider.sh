#!/bin/sh
set -eu
BASE_URL=${AI_GATEWAY_URL:-http://127.0.0.1:8787}
printf 'Gateway health (no provider key required):\n'
curl --fail --silent --show-error --max-time 5 "$BASE_URL/health"
printf '\n\nProvider connectivity (requires backend/.env configuration):\n'
response_file=$(mktemp /tmp/lifepilot-provider-response.XXXXXX)
status=$(curl --silent --show-error --max-time 40 -X POST "$BASE_URL/v1/assistant" \
  -H 'Content-Type: application/json' \
  --data '{"message":"Return a short friendly greeting in the answer message.","now":"2026-01-01T12:00:00.000Z","timezone":"UTC","history":[],"tasks":[]}' \
  --output "$response_file" --write-out '%{http_code}')
printf 'HTTP %s\n' "$status"
cat "$response_file"
printf '\n'
if [ "$status" -ge 400 ]; then
  printf 'Provider test failed. Review the safe error above and the gateway terminal for the upstream HTTP status.\n' >&2
  exit 1
fi
printf '\n'
