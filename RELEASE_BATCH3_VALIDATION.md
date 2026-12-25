# Batch 3 validation — 25 December 2026

Local preparation on `codex/release-v1.0-hardening`, accepted base `5223bc3`. No commit, push, provisioning, public deployment, signing change, build upload, application reinstall or database reset in this batch. Historical uncommitted work retained.

## Confirmed results

| Check | Result / evidence |
|---|---|
| Complete Node unit/integration suite | **433 passed, 0 failed, 0 skipped, 0 cancelled**; `.local/batch3/full-tests.log` |
| Targeted policy/configuration/PostgreSQL tests | **20 passed, 0 failed**; included in full-suite total, not additional tests; `targeted-tests.log` |
| Python deployment safety tests | **3 passed, 0 failed**; `deployment-tests.log` |
| App and backend TypeScript | Passed; `app-types.log`, `backend-types.log` |
| Compiled gateway/operator CLI | Passed; `backend-build.log` |
| Policy dry run | Passed with deliberately synthetic prices, no DB connection; `policy-dry-run.json`. Not a model price quote or production configuration |
| Deployment dry run | Passed with fixture service ID and existing full commit SHA; no HTTP call; `deployment-dry-run.json` |
| Expo staging/production config evaluation | Passed with non-live placeholder public endpoints; `expo-config-summary.json`. No prebuild, signing or installation |
| Shell validation script syntax / Git whitespace | Passed |
| Existing simulator SQLite | Read-only integrity `ok`, schema13. All54 tasks, 1settings row, 53reminders, 73occurrences and140ledger records exactly equal to Batch2 after-snapshot, including row values. `data-preservation.json` |
| Storage | Approximately23GiB available at final inspection; no new simulator or native build |

New regressions verify combined staging/production budget allocation with margin, configurable ceilings and integer arithmetic, invalid/missing prices/limits, expensive reservation rejection, disabled-only policy application preserving prior request history, fifth admission/sixth rejection, repeated policy application without quota reset, distinct build identities preserving the existing development Team, and deployment target/redirect guards.

An initial backend type check found CommonJS-incompatible `import.meta` in the new configuration test. The test now uses an absolute `createRequire` path; the complete suite and type checks were rerun successfully. No assertions were removed.

## Not verified / deliberately not run

- Docker CLI is installed but daemon is unavailable. Validation script exited **2 (blocked)**, not passed. Image build, digest, container scan and runtime smoke remain pending. Start existing Docker Desktop and run `./scripts/validate-gateway-image.sh`; no installation needed.
- No hosted PostgreSQL migration, real SMTP/OTP, provider billing call, remote deployment or production enablement. Existing migration001 is reused; policy application was tested only against isolated disposable PostgreSQL fixtures, never app data.
- No new Maestro or native Release build: changes are deployment/operator/configuration and documentation; reminder/UI/runtime policies are unchanged. Batch2's three Maestro passes, clean unsigned build and final JS export remain historical evidence, not Batch3 reruns. The new EAS staging variant still needs a signed candidate check.
- No new physical-device test or TestFlight pass. Reuse unaffected Phase2 Expo Go results; signed standalone behavior is an outstanding acceptance gate.
- No new dependency changes or audit: Batch2 zero critical/high, three moderate and Expo Doctor19/20 remain the last recorded results, not a fresh scan.
- Account deletion is a documented release blocker; sign-out/revocation does not implement deletion. Retention and provider terms remain approval/implementation gates.

## Scope and remaining gates

See RELEASE_INFRASTRUCTURE_BATCH3.md for hosting comparison, exact operator commands, secret management, health and rollback; RELEASE_PRIVACY_BATCH3.md for actual data behavior, deletion gap and proposed retention; RELEASE_STORE_METADATA.md for store drafts and one consolidated TestFlight session.

Production admission stays disabled. No app SQLite migration, reminder-engine changes, signing identity changes or existing data mutations. Readiness is **not achieved** until account lifecycle/privacy, hosted security/billing acceptance and signed distribution checks pass. The calendar does not supersede those gates.
