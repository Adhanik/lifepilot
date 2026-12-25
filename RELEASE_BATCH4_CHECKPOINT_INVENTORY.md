# Batch 3 + 4 release checkpoint inventory — 25 December 2026

Existing private repository and release branch verified. This is an explicit reviewed path list, not blanket staging. Includes accepted Batch3 local preparation and validated Batch4 changes. All pre-existing personal/historical reports remain on disk outside the checkpoint. No main merge or force-push.

Bounded credential-pattern/content review found no real credential values in these candidates. This does not claim a full repository-history secret audit. Example credentials and test identities are synthetic. Certificates, Docker fixture env files, database snapshots, screenshots, generated artifacts and logs remain ignored under `.local/`; no existing application database is committed.

PROJECT_HANDOVER.md is staged from the new reviewed Batch4/Batch3 prefixes plus the previously committed sanitized handover. Its complete local historical working copy remains untouched. README.md, LIFEPILOT_PLAN.md, .maestro/README.md and personal historical reports retain their existing local modifications.

Reviewed checkpoint paths:

- `.dockerignore`
- `.gitignore`
- `app.config.js`
- `eas.json`
- `RELEASE_DISTRIBUTION_STEPS.md`
- `RELEASE_READINESS.md`
- `RELEASE_BATCH3_VALIDATION.md`
- `RELEASE_BATCH4_VALIDATION.md`
- `RELEASE_INFRASTRUCTURE_BATCH3.md`
- `RELEASE_PRIVACY_BATCH3.md`
- `RELEASE_PRIVACY.md`
- `RELEASE_STAGING_SETUP.md`
- `RELEASE_STORE_METADATA.md`
- `backend/Dockerfile`
- `backend/RELEASE.md`
- `backend/admission.test.ts`
- `backend/admission.ts`
- `backend/auth.ts`
- `backend/grants.sql`
- `backend/migrate.ts`
- `backend/operations.sql`
- `backend/production.env.example`
- `backend/render.yaml`
- `backend/runtime.ts`
- `backend/security.test.ts`
- `backend/server.ts`
- `backend/tsconfig.build.json`
- `backend/account-worker-grants.sql`
- `backend/account-worker.ts`
- `backend/accounts.test.ts`
- `backend/accounts.ts`
- `backend/config/launch.json`
- `backend/configure.ts`
- `backend/launch-policy.test.ts`
- `backend/launch-policy.ts`
- `backend/migrations/002_account_lifecycle.sql`
- `backend/release-config.test.ts`
- `backend/render.staging.yaml`
- `backend/staging.env.example`
- `scripts/deploy-gateway-test.py`
- `scripts/deploy-gateway.py`
- `scripts/validate-gateway-container.py`
- `scripts/validate-gateway-image.sh`
- `src/features/assistant/CloudAccessCard.tsx`
- `src/features/assistant/cloud-auth.test.ts`
- `src/features/assistant/cloud-auth.ts`
- `PROJECT_HANDOVER.md`
- `RELEASE_BATCH4_CHECKPOINT_INVENTORY.md`
