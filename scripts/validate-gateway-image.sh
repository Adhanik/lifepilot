#!/bin/sh
# Local only: no push, port publication, service provisioning or provider calls.
set -eu
cd "$(dirname "$0")/.."
command -v docker >/dev/null 2>&1 || { echo 'Docker CLI unavailable; no installation attempted.'; exit 2; }
docker info >/dev/null 2>&1 || { echo 'Docker daemon unavailable. Start the existing Docker Desktop, then rerun this script.'; exit 2; }
tag=lifepilot-gateway:local-validation
docker build --platform linux/amd64 --file backend/Dockerfile --tag "$tag" .
docker run --platform linux/amd64 --rm --network none --read-only --entrypoint node "$tag" -e 'if(process.getuid()===0)process.exit(1); require("./dist/backend-runtime/backend/server.js");'
set +e
result=$(docker run --platform linux/amd64 --rm --network none --read-only --cap-drop ALL --security-opt no-new-privileges "$tag" 2>&1)
status=$?
set -e
[ "$status" -eq 1 ] || { echo 'Disabled startup did not fail with expected exit code'; exit 1; }
printf '%s' "$result" | grep -q 'Gateway startup refused' || { echo 'Unexpected disabled-startup result'; exit 1; }
echo 'Image built; non-root import and disabled-production startup verified. No network/ports/provider calls.'
echo 'Hosted TLS, real auth, database readiness and provider billing still require approved staging acceptance.'
