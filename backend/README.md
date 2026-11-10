# LifePilot local AI gateway

Development-only, provider-independent OpenAI-compatible gateway. It is intentionally not production-ready.

## Setup

1. Copy `.env.example` to `.env` in this directory.
2. Supply a provider endpoint, API key, and model yourself. Never reuse credentials from Cline or other tools.
3. From the repository root, start with `npm run ai:gateway` (the script loads `backend/.env` using Node's `--env-file` option).
4. Ensure the iPhone and Mac are on the same network. The Expo app automatically uses the Mac's Expo host on port 8787. Alternatively set `EXPO_PUBLIC_AI_GATEWAY_URL` in a local `.env`.

The mobile app sends the user message, recent chat messages, current time/timezone, and up to 50 relevant local tasks/reminders. Do not use sensitive sample data with an untrusted provider. Provider retention policies apply.

## Production requirements

Before public deployment, add authenticated users, per-user authorization, durable distributed rate limits, abuse/spam protection, secrets management, TLS, monitoring without conversation content, privacy/retention controls, and a reviewed structured-response schema. The local in-memory rate limiter resets on restart and is not abuse protection for the public internet.
