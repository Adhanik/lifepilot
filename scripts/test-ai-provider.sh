#!/bin/sh
set -eu
BASE_URL=${AI_GATEWAY_URL:-http://127.0.0.1:8787}
printf 'Gateway health (no provider key required):\n'
curl --fail --silent --show-error --max-time 5 "$BASE_URL/health"
printf '\n\nProvider connectivity (requires backend/.env configuration):\n'
curl --fail --silent --show-error --max-time 40 -X POST "$BASE_URL/v1/assistant" \
  -H 'Content-Type: application/json' \
  --data '{"message":"Reply with a short greeting.","now":"2026-01-01T12:00:00.000Z","timezone":"UTC","history":[],"tasks":[]}'
printf '\n'
