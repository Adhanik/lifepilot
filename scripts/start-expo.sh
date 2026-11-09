#!/bin/sh
set -eu

PROJECT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
TRUST_BUNDLE="$PROJECT_DIR/.local/system-root-certificates.pem"

if [ ! -f "$TRUST_BUNDLE" ]; then
  printf '%s\n' 'Missing local public root-certificate bundle.' >&2
  printf '%s\n' 'Run npm run certificates:setup once, or use npx expo start on a normally trusted network.' >&2
  exit 1
fi

# Adds public macOS roots for Expo's Node process only. TLS verification stays enabled.
export NODE_EXTRA_CA_CERTS="$TRUST_BUNDLE"
cd "$PROJECT_DIR"
exec ./node_modules/.bin/expo start --clear --port 8081 "$@"
