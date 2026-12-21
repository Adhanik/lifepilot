# Release hardening Batch 2 — 21 December 2026

Local implementation is complete; production enablement and signed-device acceptance remain gated. This report supersedes Batch 1 results only for the checks explicitly repeated here.

## Checkpoint and preserved work

Verified repository `/Users/amitdhanik/lifepilot`, private remote `Adhanik/lifepilot` (GitHub API returned `private:true`). Created and pushed `codex/release-v1.0-hardening`, checkpoint `b8d344b`, without force-push or main merge. Reviewed the 148-path inventory: committed 126 application/test/configuration and sanitized release-document paths; held 22 historical/local documentation paths for privacy review. No original work was discarded. Bounded secret-pattern scan found zero matches; this is not a full repository-history audit.

Batch 2 adds managed-auth integration, keychain-backed optional cloud access, stable paid-request identities, PostgreSQL admission and revocation, runtime/deployment templates and fault tests. No application SQLite migration or reminder engine change. The only reminder test edit pins its clock: a December 20 future-snooze fixture expired during the current run and correctly returned null under real current time. Assertions were preserved. Initial run: 419 passed, 1 failed; final complete run: **427 passed, 0 failed, 0 skipped, 0 cancelled**.

## Evidence

Artifacts remain ignored under `.local/batch2/`; no credentials, personal database copies, screenshots or generated build products are staged.

| Check | Result |
|---|---|
| Complete unit/integration suite | 427 passed, 0 failed/skipped/cancelled; `full-tests-final.log` |
| App TypeScript | Passed; `app-types.log` |
| Backend TypeScript | Passed; `backend-types.log` |
| Compiled backend output | Passed; `backend-build.log` |
| Production disabled startup | Refused startup with exit 1 and sanitized configuration message; `production-disabled.log` |
| Release iOS JavaScript export | Passed; `ios-export-final.log` with final production configuration and validation-only public inputs; this is not a signed native build |
| Dependency audit | 0 critical, 0 high, 3 moderate, 0 low; `npm-audit.json` |
| Expo Doctor | 19/20; same seven SDK version recommendations; `expo-doctor.log` |
| Clean install/prebuild/pods | Passed in separate source snapshot; Swift patch reapplied automatically |
| Unsigned Release simulator native build | **Passed** from isolated clean source, including SecureStore and production config with validation-only HTTPS inputs; generated entitlements empty/no APNs; artifact not installed or signed |
| Maestro | **3 flows passed** (consent cancellation; populated hydration/restart/foreground; settings/scheduling diagnostics). **1 earlier attempt incomplete/failed infrastructure startup** (XCTest Accessibility timeout); no application assertion was reached on that attempt |
| Existing simulator SQLite | Before/after integrity ok, version 13; all 54 task rows and settings exactly unchanged, all 53 reminder / 73 occurrence / 140 ledger identities retained; original occurrence statuses and dates preserved |

The PostgreSQL tests start an isolated loopback cluster with generated test-only credentials, no OS user creation, and retained disposable scratch. They test two independent pool/replica connections, admission races, duplicate/conflicting IDs, user/global budgets and concurrency, revoked/unknown users, reserve-to-dispatch revocation, gateway reconnect, UTC rollover, settlement ordering/idempotence, uncertain work after expiry, unmetered and abnormal usage, additive migration rerun and least-privilege runtime grants. They do **not** contact Supabase, a real AI provider or production storage.

HTTP fault injection verifies rejected/missing authentication, invalid IDs, auth/database/provider outages, quota exhaustion, malformed replies, cancellation, caller timeout with still-running provider operation and delayed success. Claims-contract tests are not a substitute for real managed JWT/OTP validation. Keychain adapter tests use injected storage for large/Unicode tokens, interrupted manifest writes, missing chunks, serialization and sign-out isolation. Physical iOS keychain/refresh/OTP acceptance remains pending.

## Dependency and build disposition

The three moderate package findings are **two minimatch advisories** propagated through the same `@expo/fingerprint → expo` build-tool chain: glob amplification (GHSA-g3hv-75wg-m249) and literal escaping (GHSA-c859-jr93-m5j4). Current compatible minimatch 10.x remains 10.2.6; installed fingerprint 0.21.10 requires ^10.2.6. Patched minimatch 11.0.19 is a major change and fingerprint 0.22.0 is outside the installed compatible line. No forced override/downgrade was applied. Restrict builds to reviewed source and trusted inputs; do not run untrusted build hooks. Remaining risk acceptance or compatible upstream update is required before final release.

Doctor still recommends expo ~58.1.4, expo-router ~58.1.1, react-native-screens ~4.31.0, expo-notifications ~58.1.12, expo-sqlite ~58.0.19, expo-status-bar ~58.0.6 and react-native 0.88.2. SecureStore matches the installed SDK's supported range. Warnings were not hidden with install exclusions. No broad dependency upgrade was made.

New dependencies: Supabase SDK, pg, SDK-compatible expo-secure-store; dev @types/pg and pinned embedded-postgres test wrapper (bundled PostgreSQL 17, not PostgreSQL 19 beta). The wrapper's beta version is test-only, not deployed runtime. Clean npm install reports unapproved optional install scripts for embedded PostgreSQL, esbuild and fsevents; it succeeds and the explicit test runner rehydrates its own binary symlinks. No global allow-all was applied.

## Production and physical verification not yet claimed

- No hosted project, SMTP delivery, real OTP/JWT refresh, production DB grants/backups or real provider billing tested. No external service purchased or publicly deployed.
- Invitation-only allowlist is the safe implemented enrollment policy. Public self-service signup/abuse strategy and in-app account-deletion/privacy obligations require a release decision; they are not silently treated as done.
- Unknown provider outcomes retain cost **and concurrency**, including after restart/day rollover; owner/provider-supported recovery is needed to restore those slots. The gateway will sacrifice availability rather than assume cancellation or refund uncertain spend.
- Backend currency accounting uses UTC; existing notification allowance still uses device-local dates and is unchanged. Elapsed notification requests remain attempts, never confirmed deliveries.
- Auth/consent tests do not establish provider retention terms or guarantee a bill limit beyond configured tokenizer/pricing contracts. Provider-side hard caps and validated prices are required.
- No signing changes or app reinstalls. The existing development bundle and Expo Go databases are separate from the proposed production bundle. A fresh production identifier does not automatically migrate their data.
- Previous physical V6–V8 notification evidence belongs to Expo Go; no new iPhone/TestFlight pass is claimed here.

Build scope: the unsigned Release snapshot was made before the final one-sentence Settings disclosure naming Supabase. Native/auth code is identical; final disclosure is separately checked by TypeScript/JS export. This is a reproducibility check, not the App Store candidate. Docker CLI exists but its daemon is unavailable, so no container build/push is claimed. The compiled backend and disabled startup were validated directly.

Initial disk availability fell to approximately 12–13 GiB, so native/Maestro work was deferred. Availability later recovered to approximately 34 GiB without this batch deleting user data. Native and Maestro runs then used continuous 15 GiB stop guards. Minimum observed during monitored native/Maestro runs: **25.780 GiB**.

Final security review reproduced and fixed a pre-enrollment revocation edge case: the initial implementation only recorded revocation if a principal already existed. A signed-out session could regain access after later account approval while the JWT remained valid. Revocations are now independent of enrollment and recorded unconditionally for a verified identity. The focused before-fix test failed as expected (`future-enrollment-before.log`); final full-suite results include the fix. The gateway schema has not been deployed; application SQLite is unchanged.

The native development build's existing “Error reading persisted…” diagnostic overlay was dismissed by the pre-existing Maestro helper; no application error suppression was added. This known development/native warning remains visible in artifacts and must be checked on the signed candidate. It did not prevent populated task hydration assertions. Local artifacts/screenshots may contain personal task data and remain ignored.

Final simulator diagnostics captured completed reconciliation, wait 0 ms / execution 342 ms, zero native-only, ledger-only, mismatched, stale or unclassified requests. This is a captured simulator result, not a phone delivery guarantee. Two existing ledger reservations changed from scheduled to elapsed during normal reconciliation; no counters were reset and this is not confirmed delivery. No new task fixture was created. Read-only details: `data-preservation.json`, `sqlite-before.json`, `sqlite-after.json` (all ignored).

Final source checks: app/backend TypeScript and whitespace passed. Final full suite includes the pre-enrollment revocation fix: **427 passed / 0 failed / 0 skipped / 0 cancelled**. Final production JS export succeeded, and a bounded string scan found none of the three development-control labels checked. These do not substitute for the consolidated signed TestFlight acceptance session.
