# Batch 4 validation — 25 December 2026

Scope: final cloud-account lifecycle blockers, Docker acceptance, free staging preparation, privacy/provider-cost accuracy and the explicitly authorized reviewed release-branch checkpoint. No reminder-engine changes or new app SQLite migration. No real personal account deletion, cloud purchase/deployment, production enablement, signing change, Apple upload or main merge.

## Implementation evidence

- `backend/accounts.ts`, `account-worker.ts`, migration002: fresh OTP evidence (signed `amr`, not refreshed JWT `iat`), exact typed confirmation, durable pending/deleted state, immediate account-wide gateway denial under admission lock, idempotent Auth hard deletion, leased retries and conservative unresolved billing preservation.
- Client `cloud-auth.ts` / `CloudAccessCard.tsx`: new code verification, explicit local-data-preservation copy, secure status receipt before destructive confirmation, acknowledged sign-out, pending/completed distinction, lost-response/restart recovery and isolation from a different newly signed-in account. No local database wipe or app uninstall.
- `admission.ts`: stable server-keyed normalized-email usage identity across recreated accounts, preserved current-period charges and concurrency, operator-only public enrollment switch and durable registration throttles. Staging default remains invited/allowlisted. Existing five-per-user/day and $18 combined reservation policy retained.
- Worker separates privileged Auth administration from gateway/mobile credentials. Settled request/session/fingerprint data is scrubbed; eligible deletion-related usage/tombstones expire after90days. Unresolved charges retain evidence until resolution; a worker schedule and alerts are required for production. No claim that all provider records disappear instantly or active-account history already has a finite purge.
- Docker base pinned to resolved multi-platform Node24.22.2 digest. Final image validation explicitly targets Linux AMD64 for Render. No ports published; no image push or production provider/Auth request.

## Automated results

| Check | Result |
|---|---|
| Complete Node unit/integration suite | **445 passed, 0 failed, 0 skipped, 0 cancelled** |
| Python deployment guard tests | **3 passed, 0 failed** |
| App/backend TypeScript and gateway/worker compilation | Passed |
| Docker non-root import and disabled production startup | Passed; startup refused with expected exit1 |
| Disposable PostgreSQL over verified TLS | Both migrations applied twice; succeeded without reset |
| Container staging runtime | `/health`200; `/ready`200 with enabled fixture policy; `/ready`503 with disabled policy; unauthenticated assistant401 |
| Graceful idle SIGTERM | Container exit0 within10seconds; does not establish every possible in-flight failure mode |
| Read-only existing simulator SQLite | Integrity ok, schema13; all54 tasks/1settings/53reminders/73occurrences/140ledger rows exactly equal to Batch2 baseline |
| Git whitespace | Passed |

Ignored evidence: `.local/batch4/` contains full-tests.log, python-tests.log, type/build logs, docker-amd64.log, container-results.json, data-preservation.json and remote-verification.json. Final Linux AMD64 image ID: `sha256:febf551d03ddc417d7e35efc295db5fac8c824d0c0a78aad69f583c0dba9ca1c`. Approximately12GiB remained at closure; no simulator/native rebuild or data cleanup was performed. The same ID is in container-results.json; the image is local only. Do not publish fixture credentials, certificates, raw SQLite snapshots or personal historical reports.

Fault coverage includes stale/future/missing OTP, refreshed-token rejection, wrong subject/confirmation, revoked sessions, deletion-before-dispatch, existing dispatched/uncertain work, failed Auth request, delayed worker completion, duplicate workers, expired lease/restart, lost response recovery, repeated status, recreation/common email aliases, other-account isolation, original allowance preservation, controlled public enrollment across replicas/day rollover and unchanged runtime quota/record-delete restrictions.

One initial new Auth-worker mock failed because the installed Supabase SDK performs a GET before DELETE and parses legacy errors using `error_code` without a newer API-version header. The fixture now follows that real SDK contract; hard-delete and explicit user-not-found assertions remain. Final suite passes. No production failure was hidden or assertion weakened.

## Limits / remaining acceptance

- Auth/provider calls in automated tests are mocked disposable identities; actual Supabase OTP, fresh `amr`, deletion/session behavior, SMTP delivery and paid inference accounting need hosted staging acceptance.
- Docker local runtime was tested; no hosted deployment, container-CVE scan certification or final managed-host behavior is claimed.
- No new Maestro or physical iPhone/TestFlight result. Unchanged completed reminder tests were not repeated manually. The new authenticated deletion UI requires one consolidated signed/hosted acceptance session.
- No new dependency installation/update; previous zero critical/high, three moderate and Doctor19/20 remain historical results, not a new vulnerability scan.
- The public registration switch is off. Email verification, durable throttles and global budgets limit abuse; no claim of unique-person identity. Native CAPTCHA/attestation is not implemented.
- RouterHub publicly documents cap overrun from in-flight usage. Strict $20 provider liability remains unresolved despite the application margin. Current privacy/controller/model choices are publication gates.
- Old binaries ignoring deletion tombstones are not a safe rollback. Preserve additive migration/accounting; disable admission and roll forward if necessary.

The repository remains suitable for **free invitation-only staging preparation**, not automatic production or Apple submission. Exact sequential owner steps are in RELEASE_STAGING_SETUP.md; no paid staging provisioning is needed.
