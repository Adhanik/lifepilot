> **Batch 4 current guidance (25 December):** RELEASE_STAGING_SETUP.md and RELEASE_PRIVACY.md at repository root supersede the historical paid-staging/account-deletion proposals below. Cloud deletion is now implemented locally; migration002, runtime/worker grants, stable ACCOUNT_HMAC_SECRET and hosted acceptance are required. Staging is Free/invitation-only; production enrollment stays disabled until approved. See RELEASE_BATCH4_VALIDATION.md. No public production enablement, signing or Apple upload occurred.

# Batch 3 production infrastructure preparation — 25 December 2026

Status: local preparation only. No paid resources, public endpoint, provider request, signing change, upload or submission. Existing branch `codex/release-v1.0-hardening`, accepted base `5223bc3`. No broad audit or engine redesign repeated.

## Recommended architecture and current cost comparison

Three managed providers considered; Supabase is the shared Auth/PostgreSQL component, not a replacement runtime for the existing Node server.

| Provider / role | Current entry price | Persistence / backups | Region and cold starts | Reliability / fit |
|---|---|---|---|---|
| **Render Starter: Node gateway** | $7/month compute on $0 Hobby workspace; workspace upgrades, bandwidth and build overages extra | Gateway filesystem is ephemeral; all durable admission goes to Supabase PostgreSQL. Redeploying the gateway must not erase quotas | Singapore available. Paid service does not idle-sleep; deploys/restarts still have startup time | Recommended: existing Docker/Node architecture, predictable base compute and managed TLS. Single small instance is not HA or an enterprise SLA |
| **Supabase Pro: Auth + PostgreSQL** | $25/month organization base with one Micro project covered by compute credit; another Micro project about $10/month | Durable PostgreSQL; daily backups with 7-day retention on Pro. PITR is an additional paid option, not included | Select exact Singapore `ap-southeast-1`; Mumbai also available, but co-locate with gateway for lower network latency. Pro does not pause for inactivity | Recommended shared auth/database platform already integrated. Backups need a restore drill; regional outages and dependency failures remain possible |
| **Railway: alternative Node gateway** | Hobby $5 monthly minimum applied to usage; Pro $20 minimum. RAM $10/GB-month, CPU $20/vCPU-month, egress extra | Use the same Supabase durable store; do not add a second database solely for this app. Gateway disk can remain ephemeral | Singapore available; paid plans can run always-on. Do not enable serverless sleeping for launch | Compatible Docker/Node alternative, but usage-variable spend and plan selection are less predictable. Advertised availability targets are not a guarantee for this topology |

Sources checked 25 December: [Render pricing](https://render.com/pricing), [Render regions](https://render.com/docs/regions), [Render service behavior](https://render.com/docs/faq), [Supabase pricing](https://supabase.com/pricing), [multi-project billing](https://supabase.com/docs/guides/platform/billing-faq), [backups](https://supabase.com/docs/guides/platform/backups), [regions](https://supabase.com/docs/guides/platform/regions), [Railway pricing](https://docs.railway.com/pricing), [Railway regions](https://docs.railway.com/deployments/regions).

**Choose Render + Supabase, both Singapore.** Production-only base: **$32/month**. Fully isolated always-on staging plus production: **$49/month** ($14 Render + $35 Supabase). With a $20 AI planning ceiling, budget **$69/month** for both environments, before taxes, domain, email upgrades, resource overages or provider fees. This is a planning allowance, not a contractual all-in bill cap. A temporary local staging setup avoids the extra $17 while provisioning is pending; a free hosted staging tier can pause and lacks the same backup guarantee. Never use production identities/data in staging to save cost.

Email: recommend existing verified-domain SMTP if available; otherwise **Resend Free**, currently 3,000 emails/month and 100/day, with paid Pro listed at $20/month if needed. Disable open/click tracking for auth email. A domain/DNS is still required; deliverability and quotas must be tested. [Resend pricing](https://resend.com/pricing). Supabase's default sender is unsuitable for launch: it restricts recipients and has a 2-email/hour default limit, without a delivery SLA. Configure custom SMTP and inspect actual rate limits; the Management API path can leave the low default unchanged. [Supabase SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [auth limits](https://supabase.com/docs/guides/auth/rate-limits).

## Launch configuration: exact semantics

`backend/config/launch.json` prepares:

- Free core app; no subscriptions, advertisements, advanced memory or cloud sync.
- Optional cloud sign-in and separate cloud-data consent. Offline reminders/local commands require neither.
- **Up to five admitted cloud requests per authenticated user per UTC calendar day**, subject to shared budget/concurrency. Local commands and rejected duplicate retries do not add paid requests. An admitted request can consume its request allowance even if subsequently cancelled or the provider fails. It is not a promise of five successful answers. Midnight UTC is 05:30 in India; reminder allowance remains device-local and unchanged.
- Configurable monthly ceiling **20,000,000 micro-USD ($20)** with **10% safety margin**, leaving **$18 combined** in separate environment ledgers. Production gets **$17.50/month**, staging **$0.50/month**. Do not configure $18 independently in both databases. Production daily cap $2; staging $0.50. One active request/user, two globally/environment. These conservative daily/concurrency defaults are recommended launch choices and remain operator-configurable.
- Per-user cost reservation accommodates five worst-case requests at the **explicit approved model prices**. Missing/zero/invalid prices and a reservation too large for the environment refuse preparation. No prices were guessed and no production model was selected by this batch.
- Configuration always sets SQL admission **disabled**, and retains every existing request/usage/revocation record. Applying it again cannot reset spend. Unknown provider outcomes remain charged and occupy concurrency until verified resolution, as in Batch 2.

The $2 margin is not a substitute for provider billing controls. Confirm actual input/output/reasoning/cache fees, tokenizer bounds, billing period and **a shared provider-side $20 hard cap or equivalent prepaid/no-auto-top-up control** for both environment keys. If unsupported, the strict monetary ceiling remains unverified; do not promise it. Do not raise a budget simply because unknown outcomes fill it. Reallocating staging/production mid-month must account for usage already charged in both databases and must not grant a fresh $18.

## Docker and deployment automation

Docker CLI exists; daemon is unavailable. No system installation attempted. `scripts/validate-gateway-image.sh` exited 2 with an explicit unavailable message; no image build is claimed. The Docker context is now allowlisted to package/lock, required backend source/config/migrations and assistant schema, excluding personal reports, SQLite files, caches and environment secrets. TypeScript compilation succeeds separately.

When the existing Docker Desktop is running, from repository root:

```sh
./scripts/validate-gateway-image.sh
```

This builds locally, verifies non-root module loading, and checks that disabled production startup exits 1. Containers use no network/published ports for smoke tests. It does not push images, enable the gateway or contact a provider. Follow with hosted staging TLS/auth/budget/DB-failure tests only after approval. Base image version is fixed; record the resolved digest and scan the built image before promotion. No image digest or container vulnerability result is claimed yet.

Render templates: `backend/render.staging.yaml` and `backend/render.yaml`; separate service names, Singapore, auto-deploy off, NODE_ENV=production in both, GATEWAY_ENABLED=false, and `/ready` health checks. **A Render web service has a public address even if called staging. Creating/exposing it needs approval.** Disabled configuration intentionally fails startup/readiness; never switch to development mode to pass health checks.

`scripts/deploy-gateway.py` is dry-run-first automation for an already approved service and a full reviewed commit SHA. It verifies the local commit and remote service name, rejects redirects, reads API credentials only from the environment and never changes budgets or enablement. No HTTP deployment request was made. Example dry run after a service exists:

```sh
python3 scripts/deploy-gateway.py staging --commit REVIEWED_40_CHARACTER_COMMIT_SHA
```

Set `RENDER_STAGING_SERVICE_ID` / `RENDER_PRODUCTION_SERVICE_ID` separately. **Only after explicit owner approval**, `DEPLOYMENT_APPROVED` must match the selected environment and `--execute` must be provided; a protected `RENDER_API_KEY` authorizes the API. A deploy submission is not success—check deployment status and `/ready`. Verify GitHub repo access, exact commit, service branch/config and auto-deploy off in the dashboard before invoking. The script does not provision services. API contracts: [trigger deploy](https://api-docs.render.com/reference/create-deploy), [retrieve service](https://api-docs.render.com/reference/retrieve-service).

## Database preparation, health and rollback

Use separate managed PostgreSQL projects and credentials for staging and production. Prefer Supabase session-mode pooler if direct IPv6 routing is unavailable; verify its certificate with normal TLS/managed CA. `databasePool` strips URL SSL overrides and requires certificate verification. Application SQLite is not involved.

After approved provisioning, use the migration-owner connection via protected environment variables, not shell history or chat. Never run these against the installed iPhone database:

```sh
./node_modules/.bin/tsc -p backend/tsconfig.build.json
node dist/backend-runtime/backend/migrate.js
node dist/backend-runtime/backend/configure.js staging --dry-run
# Separate, expressly approved mutation, after target verification:
node dist/backend-runtime/backend/configure.js staging --apply
```

The dry run requires `AI_INPUT_MICROS_PER_MILLION` and `AI_OUTPUT_MICROS_PER_MILLION`; neither is a secret. `--apply` additionally requires matching `DEPLOYMENT_ENVIRONMENT`, `EXPECTED_DATABASE_HOST` and `DATABASE_URL`. Host matching is an operator guard, not proof of project identity: compare the provider project reference, DB username/role and environment secret group before execution. Both Supabase projects may use database name `postgres`.

Existing migration `001_gateway.sql` is idempotent and disables new policy by default; Batch 3 adds no app or gateway schema migration. Apply `backend/grants.sql` to the dedicated runtime login after migration. Keep migration credentials out of the running gateway. Set prices/limits with the operator role; runtime cannot change budget amounts or enroll users. Keep schema out of Supabase exposed schemas. Under no circumstances use service-role secrets in mobile configuration.

`/health`: shallow process liveness. `/ready`: configured provider inputs plus reachable/enabled SQL admission; no paid call and no proof of provider/Auth uptime. Configure managed alerts for 5xx/429 rates, readiness, settlement failures, oldest uncertain work, 50/80/90% cost thresholds and auth/email failures. Use `backend/operations.sql` for read-only aggregates. Do not log Authorization headers, OTPs, prompts/task context or raw provider errors; verify host access-log/IP retention separately.

Rollback: disable SQL admission under the same transaction lock (`pg_advisory_xact_lock(19801220)`); keep the ledger and unresolved outcomes; redeploy the last verified commit/image without schema rollback; recheck liveness/readiness and enable only after explicit review. Never restore a stale database over newer billing records or reset request IDs. Backups require an isolated restore drill and reapplication of account-deletion tombstones before reconnecting traffic; Supabase custom-role passwords may need resetting after restore. A managed daily backup can lose recent admission records if restored blindly, so a restore alone is not safe spend recovery.

## Consolidated owner actions (no execution implied)

1. Approve **Render Starter + Supabase Pro, Singapore** and whether staging stays local initially or costs the extra ~$17/month. Provide account access through the service UIs; enable MFA. No shared personal credentials in chat.
2. Approve the proposed $17.50/$0.50 split, 10% margin and $2 production daily guard. Confirm production model, prices, actual provider cap/no-auto-top-up behavior and data-processing terms. Use separate provider keys under the shared cap.
3. Approve separate Supabase projects, invited cloud accounts versus public enrollment, and runtime/migration secret groups. Current code is invitation-only; a general public signup launch is **not implemented**. Cloud login alone also does not grant principal allowlist access.
4. Supply/approve a domain, sender and support/privacy URLs; authorize DNS/SPF/DKIM/DMARC and SMTP configuration. Resend can begin at $0 within limits; domain and mail upgrades are separate decisions.
5. Approve a compliant in-app account-deletion initiation flow and finite retention policy; see RELEASE_PRIVACY_BATCH3.md. Sign-out is not deletion, and customer-support email alone is not the proposed solution.
6. Start the existing Docker Desktop (or approve a managed build environment); then validate the image without deployment. After hosted synthetic-data acceptance, separately approve public endpoint exposure and enablement.
7. Confirm paid Apple Developer team, permanent bundle availability, App Store Connect and Expo project access; approve signing/upload separately, then complete one consolidated TestFlight session. Metadata and exact steps are in RELEASE_DISTRIBUTION_STEPS.md and RELEASE_STORE_METADATA.md.

The 25 December production-readiness target has not been achieved: external infrastructure, deletion/privacy closure and signed acceptance remain gates. A 26 December submission should depend on completed evidence, not the calendar. Apple approval/year-end release cannot be guaranteed.
