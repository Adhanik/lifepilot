# LifePilot local AI gateway

Development-only, provider-independent OpenAI-compatible gateway. It is intentionally not production-ready.

## Setup

1. Copy `.env.example` to `.env` in this directory.
2. Supply a provider endpoint, API key, and model yourself. Never reuse credentials from Cline or other tools.
3. From the repository root, start with `npm run ai:gateway` (the script loads `backend/.env` using Node's `--env-file` option).
4. Run `npm run ai:health` to check the key-free `/health` endpoint. It reports whether provider configuration is present but never exposes secrets.
5. After configuration, run `npm run ai:test-provider` to make a harmless greeting request through the real provider. Provider errors are returned without logging credentials.
6. Ensure the iPhone and Mac are on the same network. The Expo app uses the Expo host's LAN address on port 8787. Alternatively set `EXPO_PUBLIC_AI_GATEWAY_URL` in a local `.env`.

Required provider variables are exactly `AI_PROVIDER_URL`, `AI_PROVIDER_API_KEY`, and `AI_MODEL`. Obtain their values from your provider's own documentation; do not assume RouterHub/Cline settings are reusable.

The mobile app sends the user message, recent chat messages, current time/timezone, and up to 50 relevant local tasks/reminders. Do not use sensitive sample data with an untrusted provider. Provider retention policies apply.

## Production requirements

Before public deployment, add authenticated users, per-user authorization, durable distributed rate limits, abuse/spam protection, secrets management, TLS, monitoring without conversation content, privacy/retention controls, and a reviewed structured-response schema. The local in-memory rate limiter resets on restart and is not abuse protection for the public internet.
