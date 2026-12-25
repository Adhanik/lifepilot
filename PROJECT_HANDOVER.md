# Release Hardening Batch 4 — 25 December 2026

Current repository `/Users/amitdhanik/lifepilot`, existing release branch `codex/release-v1.0-hardening`. Read RELEASE_BATCH4_VALIDATION.md, RELEASE_STAGING_SETUP.md, RELEASE_PRIVACY.md and RELEASE_READINESS.md first. The user explicitly authorized a reviewed checkpoint/push on this private release branch, not a main merge or production deployment. Preserve historical local reports; do not blanket-stage them.

Implemented fresh email-OTP + typed DELETE confirmation, two-step durable request/Keychain status receipt, immediate all-session gateway denial, a retryable server-only Auth hard-deletion worker, settled-record scrubbing and 90-day deletion-related retention. Local reminders/tasks/conversations are not deleted. The deletion receipt supports recovery after lost response/restart and cannot authenticate AI calls or sign out a different subsequently signed-in account. Already dispatched/uncertain provider work remains charged; native reminder behavior is unchanged.

Additive gateway migration002 and worker/runtime grants are required before deploying this code. No application SQLite migration. Stable keyed verified-email budget identity groups recreation/common aliases without plaintext email storage. Production enrollment is an explicit disabled-by-default SQL switch, limited to20 new gateway principals/day and one/minute; five cloud admissions/user/UTC day and existing dollar/concurrency limits remain. Staging is invitation-only and its Render template now uses Free. Never rotate ACCOUNT_HMAC_SECRET casually or clear accounting to recover capacity.

Local Node regression suite445/445 and Python deployment tests3/3 pass, both TypeScript checks and compilation pass. Docker non-root/disabled startup and disposable TLS PostgreSQL migrations/readiness/SIGTERM checks pass; final production-architecture evidence is recorded in RELEASE_BATCH4_VALIDATION.md. Existing simulator SQLite: all54 tasks, 1settings, 53reminders, 73occurrences and140ledger rows exactly unchanged, integrity ok/schema13. No new Maestro/phone/TestFlight pass is claimed; hosted Auth tests use mocked disposable identities, not live personal accounts.

Recommended temporary staging: Render Free + Supabase Free Singapore ($0 hosting within allowances), local worker invocation during disposable acceptance; no paid always-on staging or paid staging cron. Render PG works for quotas but does not replace Supabase Auth. Production baseline remains Render Starter+Supabase Pro (~$32/month) plus a scheduled deletion worker (Render cron minimum$1); AI/domain/email/taxes/overages separate. See ordered owner setup steps in RELEASE_STAGING_SETUP.md.

Provider finding: RouterHub explicitly permits in-flight usage to exceed key limits or overdraw prepaid credit. The $18 combined reservation budget/10% margin is not proof of a strict $20 vendor liability cap. Obtain an enforceable bound or owner risk disposition before production enablement. Final model/retention terms, controller/support URLs, hosted OTP/deletion/billing acceptance and paid Apple/TestFlight setup remain gates. Do not bypass them to meet the calendar.

Cloud deletion is locally implemented, not hosted operationally verified. Production requires scheduled worker/retention execution and backlog alerts; a manual-only worker is acceptable only for temporary disposable staging. Never roll back to code that ignores deletion tombstones. New code must stay disabled until configuration and acceptance are complete. No signing change, Apple upload, purchase, public production enablement, personal data deletion, main merge or Phase3 work.

---
# Release Hardening Batch 3 — 25 December 2026 — local infrastructure preparation complete

Repository `/Users/amitdhanik/lifepilot`, branch `codex/release-v1.0-hardening`, HEAD `5223bc3` unchanged. Read RELEASE_BATCH3_VALIDATION.md, RELEASE_INFRASTRUCTURE_BATCH3.md, RELEASE_PRIVACY_BATCH3.md and RELEASE_STORE_METADATA.md before continuing. Prior Batch2/Phase2 history below remains preserved; do not repeat implementation or blanket-stage personal historical documentation.

Prepared dry-run-first deployment automation, isolated Render staging/production templates, strict Docker context allowlist, disabled-only transactional launch-policy preparation, and separate EAS staging identity. The launch policy is five admitted cloud requests/user/UTC day; $20 combined monthly planning ceiling less10% margin = $17.50 production plus $0.50 staging, with recommended $2/$0.50 daily guards. Missing approved model prices refuse configuration; no cost history or identities are reset. Provider-side shared hard cap/prepaid control remains unverified. Offline reminders/local commands remain independent.

**433 Node tests and3 Python tests pass; app/backend TypeScript and backend compilation pass.** Targeted tests included real isolated PostgreSQL quota/preservation checks. Expo config evaluates distinct staging/production IDs; development identity unchanged. Read-only existing simulator data exactly matches Batch2 snapshot:54tasks/1settings/53reminders/73occurrences/140ledger, schema13, integrityok. Docker daemon unavailable: image validation blocked, script prepared. No new Maestro/native/phone pass claimed; affected configuration requires final signed validation. Approximately23GiB free at closure.

Recommend Render Starter + Supabase Pro Singapore: ~$32/month production base, ~$49 with always-on isolated staging; up to$20 AI plus domain/email/taxes/overages separate. SMTP needs custom domain/provider. No services provisioned or publicly exposed. No purchase, commit/push, signing change, upload or data reset. Batch3 local edits remain for review.

P0 remains in-app account-deletion initiation/processing (not implemented; sign-out insufficient), final retention/provider/privacy approvals, real auth/SMTP/budget/failure acceptance, paid Apple identity/project/metadata and consolidated TestFlight candidate. Current cloud enrollment is invitation/allowlist based, not general public enrollment. Draft disclosures distinguish API prompt policy from unverified end-to-end model retention; do not promise no collection or universal zero retention. Account deletion design and finite retention proposals need the next focused approval. Do not enable cloud or submit based on local test counts alone.

Owner actions are consolidated in RELEASE_INFRASTRUCTURE_BATCH3.md. Production-readiness25December is not achieved; submission26December/year-end release remains conditional. Feature freeze and no Phase3 remain in force.

---
# Release Hardening Batch 2 — 21 December 2026 — local batch validated; hosted/signing acceptance remains

Current repository `/Users/amitdhanik/lifepilot`, private remote `Adhanik/lifepilot`, branch `codex/release-v1.0-hardening`. Read RELEASE_BATCH2_VALIDATION.md, RELEASE_READINESS.md, RELEASE_DISTRIBUTION_STEPS.md and backend/RELEASE.md first. Do not restart Phase 2 work or use Trading. User authorized this release branch checkpoint/push; no main merge/force push or signing/upload/public deployment is authorized.

Checkpoint `b8d344b` pushed: 126 reviewed source/test/configuration and safe release-document paths from the 148-path inventory; 22 historical/personal documentation paths retained locally. Existing work/data preserved. Batch 2 source and sanitized release notes are included in the reviewed follow-up checkpoint on this branch. Avoid blanket staging the historical handover/report contents; publish only the new sanitized handover prefix and reviewed source/docs.

Implemented optional invitation-only Supabase email OTP and SecureStore-backed sessions; no client secret, no sign-in for offline reminders/local commands. Server SDK verifies claims/online user, then durable principal/session checks. Sign-out disables consent first, confirms durable gateway revocation, then clears managed session; offline failure remains explicit and retriable. Persisted conversation/message IDs prevent paid retries from generating a new provider request. New SecureStore needs a native rebuild; existing development data is unchanged.

Gateway PostgreSQL migration is separate from application SQLite. Transaction advisory lock serializes per-user/day count/cost, global day/month cost, shared concurrency and idempotency. Unresolved dispatched requests retain cost and concurrency indefinitely (including restart/UTC rollover) until known completion/operator evidence. No timeout refunds or force release. Defaults disabled; no hosted auth/provider service or real AI calls were used. Deployment/TLS/grants/health/rollback/secret docs prepared. Docker daemon unavailable; compiled backend tested directly, container image pending.

**427 tests passed, 0 failed/skipped/cancelled; app/backend TypeScript and compiled backend pass. Clean npm ci/Swift patch/prebuild/pods and unsigned Release simulator build passed; no APNs entitlement.** One initial full-suite failure was an expired fixed future-snooze fixture; test clock is now pinned and original assertions preserved. No reminder production code or app SQLite schema changes. Audit 0 critical/high, 3 moderate; Expo Doctor 19/20 with same seven recommendations. Do not hide warnings or force an Expo downgrade.

**3 Maestro flows passed**: cloud consent cancellation, populated task hydration/restart/foreground, and settings/scheduling diagnostics. One initial attempt failed before assertions due to XCTest Accessibility startup; simulator restart recovered it without clearing data. Existing native persisted-record diagnostic overlay still uses the historical dismissal helper and is not newly suppressed. Captured reconciliation completed: wait0ms/execution342ms, all mismatch categories0. No new physical-device pass is claimed.

Read-only SQLite before/after: integrity ok, schema13, all54 task rows and settings exactly unchanged; all53 reminders/73 occurrences/140 ledger identities retained and occurrence statuses/original dates preserved. Two scheduled ledger records became elapsed normally, not confirmed delivered. No new fixture. Minimum monitored native/Maestro disk 25.780GiB. Final release JS export passed; development-control label scan0. Native artifact not installed/signed; final one-sentence privacy copy separately JS-exported.

A final security regression was reproduced and fixed: pre-enrollment session revocation now persists independently of the principal allowlist, preventing later approval from reactivating a signed-out session. Full427-test pass includes the fix. No production schema was previously deployed.

Remaining owner gates: approve hosting (~$32/month base Render+Supabase, before provider/email usage), region/provider terms, per-user/global dollar ceilings and invite/public account lifecycle/deletion policy; provision staging auth/SMTP/secrets and validate real OTP/refresh/revocation/billing. Confirm paid Apple distribution Team, permanent bundle availability/App Store/EAS projects, then separately authorize signing/upload. Final acceptance is one consolidated TestFlight session; previous physical successes remain Expo Go evidence. No purchases, public deployment, signing changes, app reinstall or data deletion. Feature scope stays frozen.

---
# LifePilot — Increment 3.2 final stabilization
Updated 29 November 2026. **Increment 3.2 functional implementation is approved.** Physical notification verification is tracked separately and Increment 3.3 has not been implemented.

## Approval and physical iPhone verification
The user approved Increment 3.2 functionality after physical iPhone testing confirmed:
- Daily recurring creation and Home visibility.
- Explicit `for today` completion and early advancement to tomorrow.
- Natural repeated-completion and first-person completion responses without advancing the next occurrence.
- Safe rejection of historical and future completion requests.
- Tomorrow’s pending occurrence after force-closing and reopening the app.

Outstanding physical checks, tracked separately from functional approval:
- Cancellation of today’s completed-occurrence iOS notification.
- Exactly one actual next-day notification delivery.
- The already-completed response after a full application restart (tomorrow’s pending occurrence restart persistence is already verified).

## Verified starting point
The user confirmed on a physical iPhone: one-time completion, day-after-tomorrow rescheduling, early daily completion, next-day advancement, Home refresh, safe repeated completion, and occurrence persistence across restart. The earlier 212-test suite, SQLite integration tests and Maestro reminder-persistence flow had passed. Physical cancellation and next-day OS notification delivery remained unverified. All existing uncommitted Kimi/Codex/Astra work was preserved.

## Final root causes and decisions
1. The completion regexes captured `task for today` in the task name and only accepted done/completed at the end. First-person reports such as “I’ve done … today” were not completion intents and could fall into draft parsing.
   `completion-intent.ts` now separates direct, marked and first-person completion wording from task identity and today/tomorrow/yesterday qualifiers. It returns raw and qualified identity candidates; exact raw-title precedence preserves titles such as “Call John in 2 days” and titles ending in a temporal word. Existing exact/partial matching, ambiguity clarification and confirmation remain in use. Explicit historical/future recurring completion still clarifies rather than substituting today.
2. After advancement, the reminder correctly pointed to tomorrow, but the assistant received no persisted occurrence history. Its existing safe fallback therefore could not distinguish a completed today from missing/ambiguous state.
   Completion messages now read `listOccurrences` from SQLite before routing. Exactly one valid same-day row with completed status produces a read-only answer. The next reminder is mentioned only when its future `nextAt`, current occurrence pointer, pending next occurrence, scheduled status and notification ID agree. Missing, pending, multiple same-day rows or incomplete scheduling data retain the safe clarification/limited answer. No task action or completion event is emitted for an already-completed response.

The recurrence engine, notification processor, action schema, migrations and dependencies were not changed in this final pass. No additional LLM request was introduced.

## Files changed in this final pass
- `src/features/assistant/completion-intent.ts` (new)
- `src/features/assistant/task-edit.ts`
- `src/features/assistant/assistant-flow.ts`
- `src/features/assistant/AssistantScreen.tsx`
- `src/features/assistant/final-stabilization.test.ts` (new, 9 tests)
- `src/features/reminders/early-completion-integration.test.ts`
- `PROJECT_HANDOVER.md`

## Automated evidence
- Failing regressions were captured before production changes in `.local/final-stabilization-before.log`.
- `npx tsc --noEmit`: actual TypeScript exit code 0; log `.local/final-stabilization-types.log`.
- `CI=1 npm test`: actual test exit code 0; **221 passed, 0 failed**; log `.local/final-stabilization-tests.log`.
- Focused tests cover all supplied natural variants, case/punctuation/whitespace, temporal title text, one-time/daily tasks, early/late completion, ambiguous names, missing/ambiguous history, historical/future requests, repeated answers and unverified next schedules.
- Real disposable file-backed SQLite tests execute the qualified command, close/reopen the database, return the persisted already-completed answer, preserve tomorrow’s pending row, and prove unchanged notification-event counts and native request lists. They use an injected adapter, not OS delivery.
- The final implementation pass did not perform Maestro or physical testing. The user subsequently passed the functional iPhone checks listed above. No new Maestro run was performed; there is no dedicated temporal-completion Maestro flow, and the prior reminder-persistence evidence remains below.

## Exact physical iPhone verification
From `/Users/amitdhanik/lifepilot`, run `npm start -- --tunnel`, then open the same LifePilot development build/Expo Go project used for the verified tests. The gateway is not needed for these deterministic commands.

1. Create a uniquely titled daily task such as `Drink water final`, due today at 9:00 PM, with its reminder enabled.
2. Send `Complete my drink water final task for today.` Confirm once. Home must remove today’s occurrence; Tasks/Assistant must show tomorrow at 9:00 PM and retain the series.
3. Repeat with `Complete today’s drink water final task`, `Mark drink water final as done for today`, `I have completed my drink water final task`, and `I’ve done my drink water final task today`. Each must answer that today is already complete, show the actual next reminder when scheduled, and show no confirmation card. Tomorrow must remain pending.
4. Force-close/reopen LifePilot and repeat the last command. The same answer and tomorrow’s occurrence must persist, without duplicate tasks, completion events or notifications.
5. Try `Complete drink water final yesterday` and `Complete drink water final tomorrow`; both must clarify and change nothing. Also check a missing-history/unresolved case if available.
6. Verify today’s delivered/pending notifications are cancelled and tomorrow’s notification is delivered once. These OS-level checks are still outstanding; do not infer them from the adapter tests.

Next agent: Increment 3.2 functionality is approved; do not repeat the completed parser/recurrence investigation. Track the three outstanding physical checks above separately. Increment 3.3 remains plan-only pending user approval.

---


# Physical regression stabilization follow-up
Updated 29 November 2026. Scope remains Increment 3.2.

## User-confirmed iPhone results before this follow-up
“Mark my Test2 completed” passed confirmation, completion, Home removal and counter update.
“What tasks do I have today?” passed read-only routing.
These behaviors were preserved. The new fixes below have not been tested on a physical iPhone.

## Root causes and focused changes
1. task-draft.ts matched tomorrow inside day after tomorrow. Its relative-date branch also suppressed explicit time parsing for in N days. Creation and task-edit rescheduling already share resolveTaskDraft; the rescheduler isolates the destination after the final “to”, preserving the original title.
   Longer expressions now take precedence. Calendar dates use validated local components (day/month-name/year or ISO year-month-day). Ambiguous slash dates, impossible dates and conflicting destination dates clarify. An unchanged reschedule returns an answer without a mutation.
2. notification-action-processor.ts selected the first recurrence after now. When completion occurred before 22:53, this returned the occurrence just completed and persisted its date back to reminders.next_at. Home/Tasks and queries were projecting that stored date correctly.
   Advancement now starts strictly after max(now, completed scheduledAt). followup-engine recovery uses the same boundary for a completed persisted occurrence, repairing the old state after restart. Existing occurrence cancellation, next scheduling, event deduplication, identity checks and TaskContext refresh remain in use.
3. Maestro reused picker IDs across pending draft cards. The initial ancestor-based selector attempt failed under iOS accessibility. Date/time controls and values now have draft-specific IDs, with explicit modal waits. The full existing reminder-persistence flow passed on the dedicated simulator, including selected date/time, repeated Create taps, Tasks and restart assertions.

## Evidence
Failing regressions were run before production fixes; .local/physical-regressions-before.log records the incorrect November 30 destination and today's date retained after early completion.
TypeScript passes. Full suite passes 212 tests.
The 12 temporal regression tests also pass with TZ=America/New_York, including local calendar arithmetic across DST and year boundaries.
early-completion-integration.test.ts uses real disposable file-backed node:sqlite databases with production migrations/repositories/processor and an injected native notification adapter. It covers Vit D at 22:53, completion at 21:00 and 23:00, outstanding notification/follow-up cancellation, one next-day request, stale proposal rejection, repeated command clarification, reopening SQLite, Home/Tasks projections, read-only answers, and repair of the prior persisted pointer. Rescheduling is executed through action-executor and re-read after SQLite reopening.
The native adapter proves scheduling requests and deduplication, not OS notification delivery.
Maestro passed with exit code 0; evidence in .local/physical-fixes-maestro-retry/console.log and its screenshot/log subfolders. Earlier failed attempt is retained in .local/physical-fixes-maestro.
Other logs: .local/stabilization-tests.log, .local/stabilization-types.log, .local/calendar-dst-tests.log.

## Files changed in this follow-up
- src/features/assistant/task-draft.ts
- src/features/assistant/task-edit.ts
- src/features/assistant/relative-date-regression.test.ts
- src/features/reminders/notification-action-processor.ts
- src/features/reminders/followup-engine.ts
- src/features/reminders/early-completion-integration.test.ts
- src/features/assistant/ReminderDraftCard.tsx
- .maestro/reminder-persistence.yaml
- PROJECT_HANDOVER.md

## Physical retest and remaining limits
1. On November 29, move “Call John in 2 days” to day after tomorrow at 5 PM. Both cards must say December 1. Repeat the same destination and expect “already scheduled.”
2. Before today's daily Vit D due time, complete it. Home count must decrement and Next up must show tomorrow at 22:53.
3. Repeat completion and try a stale confirmation; tomorrow must remain pending. Restart and verify the same state.
4. Confirm today's reminder/follow-ups no longer fire and tomorrow's notification fires once. Also recheck today's read-only query.
Historical or unresolved recurring completion still clarifies. Explicit calendar dates currently support full English month names in day-first form and ISO dates; ambiguous numeric formats clarify.
No physical iPhone testing or OS-delivery verification was performed in this follow-up. No Increment 3.3 work, data reset, dependency upgrades, commit or push. Stop pending user approval.

---
## Previous handover (historical context)

# LifePilot Increment 3.2 stabilization
Updated 29 November 2026.

## Entry state and preserved work
Git initially showed modified task-edit.ts and task-answers.ts plus three untracked task-conversation test files. These added complete/mark commands, priority/status edits, ambiguous-match confirmation, and expanded read-only answers. Attribution is based on the supplied Kimi handoff and checkout state, not independent authorship evidence. All were preserved except two recurring tests asserting obsolete or unsafe semantics.

## Changes
- Make/mark/complete/finish completion forms preserve task identity and confirmation. Task/reminder suffixes are stripped and exact normalized titles take precedence.
- Rescheduling splits at the final explicit “to” delimiter, preserving relative-time expressions within titles.
- Read queries route before drafts, including with an incomplete draft. Unresolved commands clarify.
- Recurring completion proposals carry an ISO occurrenceKey. Only a valid occurrence on today's local calendar date is proposed. Missing, old, future, and unresolved explicit historical targets clarify.
- Execution checks the latest reminder identity and uses the existing occurrence-aware notification processor, including its serialization, event deduplication, persistence, and next-occurrence scheduling.
- Legacy recurring proposals lacking occurrenceKey fail safely. Direct Home/Tasks completion keeps its existing path.
- Success cards display the affected occurrence time. Failed edits cannot become successful merely because the task exists.
- Task query grouping receives the supplied clock and uses recurring nextAt for display dates.
- No migration, dependency update, reset, commit, or Increment 3.3 work.

## Verification
TypeScript passed. Full suite passed 197 tests, including the four physical failures, absent/old/future occurrence identity, stale proposals, duplicate completion, and preservation of the next recurrence.
Existing notification processor tests cover concurrent actions, deleted/stale identities, recurring scheduling, and durable deduplication.
Maestro reminder-persistence was attempted on LifePilot E2E simulator. It failed at the time picker Done selector (reminder-picker-done). Creation and restart assertions were not reached.
Artifacts are under .local/stabilization-maestro; console.log contains the failure. Unit and type logs are .local/stabilization-tests.log and .local/stabilization-types.log.
No physical iPhone verification performed in this run.

## Remaining limits and next verification
Historical recurring completion is intentionally unresolved in the assistant; the user must review the desired occurrence. It never falls back to today's or next occurrence. The assistant currently requires the persisted occurrenceKey to represent today; recovery from missing or historical identity is not implemented in this parser.
The UI E2E picker failure needs investigation before declaring end-to-end stabilization verified.
Verify on iPhone:
1. “Make my Take grocery task as completed.” Confirm once and verify only that task completes.
2. “Move my Call John in 2 days task to tomorrow at 5 PM.” Verify unchanged title/identity and correct date/time.
3. “What tasks do I have today?” with and without an incomplete draft. Verify a read-only answer.
4. Complete today's daily reminder after reviewing the dated proposal. Verify Home removes that occurrence and the next remains. Try an older request and a stale confirmation after advancing the occurrence; verify clarification/error and no newer completion.
Stop at Increment 3.2 pending user review.
