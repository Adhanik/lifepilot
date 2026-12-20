# Release foundation validation — 19 December 2026

This report covers the approved local release-hardening batch, not App Store approval or physical TestFlight acceptance. Logs, screenshots and read-only database snapshots remain ignored under `.local/release-foundation/`.

## Confirmed checks

| Check | Result | Evidence |
|---|---|---|
| Complete unit/integration suite | **394 passed; 0 failed, cancelled, skipped or todo** | `tests.log` |
| App TypeScript | Passed, no diagnostics | `typescript.log` |
| Backend TypeScript | Passed, no diagnostics | `backend-typescript.log` |
| Whitespace validation | `git diff --check` passed | Final command |
| Dependency audit | **0 critical, 0 high, 3 moderate, 0 low** | `audit.json`; reachability/disposition in RELEASE_READINESS |
| Expo Doctor | **19/20 passed**, seven package-version recommendations remain | `expo-doctor.log` |
| Clean npm install | Passed from isolated snapshot working directory; postinstall applied the Swift patch | `clean-install.log` |
| Patch idempotence | Re-running hook against patched source passed without rewriting | Hook invocation |
| Clean iOS prebuild | Passed; generated entitlements empty, no APNs | `clean-prebuild.log` |
| Clean CocoaPods install | Passed with existing trusted CA bundle | `clean-pods.log` |
| Unsigned Release simulator native build | **BUILD SUCCEEDED** with Xcode 26.3, selected simulator SDK 26.2 | `unsigned-release-build.log` |
| Final iOS production-mode JS/assets export | Passed | `export-final.log` / `export-final/` |
| Production guard | Unconfigured production profile rejected; development bundle ID unchanged | Local config check |
| Release debug-control text exclusion | No development override/accelerated-followup/Inspect-all-notifications labels in exported Hermes bundle | Binary string checks |

The clean native artifact uses the existing development bundle identity, LifePilot display name and bundled `main.jsbundle`, with `CODE_SIGNING_ALLOWED=NO`. It was **not installed**, signed, uploaded or submitted. The native build validates the reproducible patch/toolchain; final JavaScript-only occurrence-binding/legacy-identity/disclosure adjustments were validated separately by the final export, TypeScript, tests and existing simulator installation. Do not distribute the temporary native artifact as the final release candidate. A fresh exact signed production candidate is still required.

## Maestro outcomes

**Four completed flows passed; one earlier attempt was interrupted and is not a pass.**

| Flow | Outcome |
|---|---|
| task-hydration-restart — first attempt | Exit 1 / incomplete. Home and Tasks assertions passed, then CoreSimulator shut down before the foreground assertion; driver teardown reported simulator error 405. No database reset or reinstall. |
| task-hydration-restart — retry | Passed after booting the same existing device. Populated Home/Tasks, restart and foreground assertions completed. |
| scheduling-status-diagnostics | Passed. Settings persistence, diagnostics availability, completed reconciliation and task visibility assertions completed. |
| release-cloud-consent | Passed. Cloud AI starts off; explicit permission prompt shown; “Not now” leaves it off. No provider request was made. |
| increment-4d-recurring-snooze | Passed with retained fixture `LPReleaseDec19Cedar`: create once despite repeated taps, verified scheduling, Snooze, restart persistence, Done for one occurrence, next occurrence/time, Today exclusion and Upcoming inclusion. |

Scheduling snapshot captured **19 December 12:03:11 PM IST**: completed reconciliation, wait **0 ms**, execution **748 ms**, native-only/ledger-only/mismatched/stale/unclassified all **0**; pending reads and mutations **0**, active none. This is that captured snapshot, not a perpetual claim or a phone performance result. It precedes the later recurring fixture. Presented count 1 is not total delivery history. The existing Expo registration/persisted diagnostic overlay was handled by the existing dismissal helper; this batch does not claim to fix that native development overlay.

Screenshots and command logs exist for each flow, including the interrupted attempt. Conditional branch skips inside a passing Maestro flow are not missing assertions; the entire first interrupted command remains excluded from pass counts.

## Data preservation — read-only inspection

The dedicated existing simulator database was opened using SQLite `mode=ro` before and after tests. No reset or reinstall was used.

- **All 53 original task rows exactly unchanged**, including titles, completion status, due dates and revisions. Total now 54 due to one retained synthetic fixture.
- **Existing settings row exactly unchanged.** Cloud AI remains disabled in its new separate consent table.
- All **52 original reminders, 71 original occurrences and 134 original ledger identifiers retained**; no missing original IDs. Totals now **53 reminders, 73 occurrences, 140 ledger requests**.
- One old automatic request changed `scheduled → elapsed`; its occurrence accounting/pointer metadata advanced normally. This is **not evidence of delivery**, despite the historical `auto_followups_delivered` column name. Other old changes were scheduling metadata (`updated_at`, one notification ID); original occurrence identities, scheduled dates and completion statuses stayed intact.
- Fixture has exactly one task, two occurrences (`completed`, `pending`), four cancelled old-occurrence requests and two scheduled next-occurrence requests. No stale Snooze remains on the next occurrence.
- Schema migrated **11 → 13** additively; SQLite integrity check **ok**.
- Minimum monitored Maestro disk space **30.449 GiB**; storage guards stayed above 15 GiB. No existing caches, simulators or user files were deleted to make tests pass.

Exact local comparison: `data-preservation.json`; full snapshots are private ignored artifacts and must not be staged or uploaded.

## New regression evidence

Tests cover strict gateway payloads/roles/timezone/context/response ceilings, provider-output cap, timeout abort, provider-error redaction and production fail-closed behavior; denied/revoked cloud consent preventing even the first fetch; private fields omitted from context while local task/reminder settings survive updates; revision CAS; legacy mutation refusal; exclusive proposal claims; stable new/legacy create identities; durable Snooze timestamp/occurrence across retries; queued stale Snooze refusal; same-task UI serialization with independent other tasks; and two queued direct completions not consuming tomorrow.

The seven-day unattended fixture uses **real isolated SQLite plus simulated native requests**. It verifies horizon exhaustion without reopening, unfinished recurrence preservation, elapsed accounting on recovery, bounded future refill, spacing and deduplication. It does not prove multi-day physical delivery or background execution.

Initial failures were diagnosed, not hidden: an old migration assertion expected version 11; claim test doubles did not support the new execution-token SQL; the new SQLite adapter initially used Node's `lastInsertRowid` rather than Expo's `lastInsertRowId`; default revision binding initially changed a legacy mock's argument positions. Tests/adapters or optional SQL binding were corrected while preserving their behavioral assertions. Two test-only TypeScript issues (NODE_ENV typing and missing adapter argument) were corrected. Final full suite and TypeScript pass.

## Remaining limits

No new physical-device verification, real provider request, production auth/quotas deployment, Docker execution, signed device archive, EAS upload or App Store submission occurred. Expo Go V7/V8 results remain prior user-reported evidence. The unsigned simulator build does not resolve the previous physical development signing issue. Public gateway admission is intentionally disabled until the documented auth/durable budget design is implemented and validated. SDK alignment warnings and moderate build-tool findings remain documented rather than suppressed.

Use the single consolidated TestFlight checklist in RELEASE_READINESS.md after owner decisions, signing and deployment approvals. Do not restart lengthy unchanged Expo Go tests or begin deferred features.
