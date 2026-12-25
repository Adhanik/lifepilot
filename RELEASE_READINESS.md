# Batch 4 current readiness — 25 December 2026

**Ready for owner-led free staging setup; not ready for public production or App Store submission.** See RELEASE_BATCH4_VALIDATION.md for verified local results and RELEASE_STAGING_SETUP.md for sequential setup and cost/provider findings. Prior sections below remain historical evidence.

Implemented and locally tested: complete cloud deletion request/processing/status flow, fresh OTP confirmation, account-wide gateway blocking, Auth hard deletion/retry, usage-preserving retention, recreation budget linkage and gated public enrollment. Existing offline/reminder data is unchanged. Docker/TLS migration/health/shutdown validation passes; 445 Node + 3 Python tests and TypeScript pass. No hosted Auth/SMTP or signed-device pass is implied.

| Priority | Remaining gate | Next action |
|---|---|---|
| P0 | Hosted staging acceptance | Owner creates free Supabase/Render Singapore staging and SMTP; configure least-privilege credentials and disposable invitations; validate OTP, real Auth deletion/session invalidation, worker retries and quota/billing |
| P0 | Provider spending contract | RouterHub documents in-flight overdelivery/cap overrun. Application margins remain, but strict $20 vendor liability is not verified; obtain a bounded contract/control or explicit owner disposition |
| P0 | Production operations/privacy | Approve production costs and schedule deletion/retention worker with alerts; finalize model terms, finite vendor retention, controller/privacy/support URLs and App Privacy answers |
| P0 | Distribution | Paid Apple team, bundle availability, EAS/App Store project, signing approval, candidate upload authorization, metadata and one consolidated TestFlight acceptance |
| P1 | Public registration / dependencies | Test SMTP limits and global enrollment/abuse controls before enabling public registration. CAPTCHA is not integrated. Existing moderate findings/Doctor warning retain previous status; no dependency changes in this batch |
| P2 | Later expansion | No memory, integrations, subscriptions, Android, cloud sync or redesign; feature freeze remains |

Temporary staging hosting recommendation is now **$0** (Render Free + Supabase Free), replacing the prior paid always-on staging proposal. Production integrated baseline ~$32/month plus cron minimum$1, with AI/domain/email/overages separate. Render PG alternative still needs Supabase Auth and provides no direct authentication replacement.

---
# Batch 3 current release status — 25 December 2026

**Local infrastructure preparation validated; not ready for App Store submission.** Accepted Batch2 base is `5223bc3`; this batch is uncommitted on the same release branch. No public deployment, signing, purchase or upload.

- **433 Node + 3 Python tests passed**, both TypeScript checks and gateway compilation passed. Existing simulator rows/settings/ledger exactly preserved. Docker daemon unavailable; image validation remains blocked. No fresh Maestro/native/physical pass claimed. See RELEASE_BATCH3_VALIDATION.md.
- Prepared isolated staging/production Render/EAS configuration, dry-run-first deployment automation, guarded transactional launch-policy setup and Docker allowlist. Five admitted cloud requests/user/UTC day; combined $20 planning ceiling with10% margin split $17.50production/$0.50staging. Gateway remains disabled; approved prices/provider hard-cap verification required.
- Recommended hosting: Render Starter + Supabase Pro Singapore, ~$32/month production or ~$49 including separate always-on staging, plus AI/domain/email/taxes/overages. Comparison, source links and consolidated owner decisions: RELEASE_INFRASTRUCTURE_BATCH3.md.

| Priority | Current remaining item | Next action |
|---|---|---|
| P0 | Account deletion and truthful retention/privacy | Approve and implement in-app deletion initiation, durable processing and finite retention; sign-out is not deletion. Finalize provider/model terms and controller/support URLs. See RELEASE_PRIVACY_BATCH3.md |
| P0 | Hosted security and billing acceptance | Approve accounts/costs/regions, custom SMTP, invitation versus public enrollment; validate real auth, revocation, database failure, spend caps and recovery before enablement |
| P0 | Signed distribution and App Store assets | Confirm paid Team, permanent identifier, App Store Connect/Expo projects; authorize signing/upload separately; finalize privacy/metadata and one consolidated TestFlight session |
| P1 | Operational confidence | Run prepared Docker validation and image scan; configure alerts, backup restore drill, retention jobs and uncertain-request handling. Three moderate findings/Doctor warning remain as previously recorded |
| P2 | Post-launch scale | Defer higher throughput and optional enhancements; no memory, subscriptions, sync, Android or redesign |

Production identifier recommendation remains `com.amitdhanik.lifepilot`, subject to availability and owner approval; `.dev` installation/data unchanged. Staging uses a distinct candidate `.staging` identifier. Exact metadata/checklists: RELEASE_STORE_METADATA.md and RELEASE_DISTRIBUTION_STEPS.md. December26 submission is contingent on evidence, not guaranteed by these local results.

---
# Production release hardening — Batch 2, 21 December 2026

**Local security foundation implemented; App Store submission remains blocked by hosted and signed-build acceptance.** See RELEASE_BATCH2_VALIDATION.md for current results and backend/RELEASE.md for deployment/recovery instructions. Historical Batch 1 text below is retained as evidence, not current authorization or status.

- Checkpoint `b8d344b` pushed to private `Adhanik/lifepilot`, branch `codex/release-v1.0-hardening`; main unchanged. Historical personal documentation held locally.
- Optional invitation-based email OTP with Supabase, keychain session storage, server-verified identity and durable session revocation. Local reminders/commands remain account-free. No client-shipped shared gateway secret.
- PostgreSQL transactional per-user/day request and cost limits, global day/month spend, shared concurrency, stable retry IDs, conservative ambiguous outcomes and kill switch. Real isolated PostgreSQL and HTTP fault tests pass. Production remains disabled by default; no public service exists.
- Deployment templates, strict TLS, runtime grants, health/readiness, secret separation, aggregate operations queries and rollback instructions prepared. Recommend Render Starter + Supabase Pro (~$32/month base, before provider/email/usage costs); approval and provisioning outstanding.
- Complete suite **427/427**, app/backend types and compiled backend pass. Audit **0 critical/high, 3 moderate**; Doctor **19/20** unchanged. Native/E2E final artifact results are recorded in the Batch 2 validation report.

| Priority | Remaining gate | Required next action / owner involvement |
|---|---|---|
| P0 | Hosted auth, spending and operational acceptance | Owner approves region, provider/model/terms, quota amounts, hosting and invitation/public access policy; provision private staging, SMTP and secrets; validate real OTP/refresh/revocation and billing before approving production enablement |
| P0 | Distribution identity and signed candidate | Owner confirms paid Apple Developer membership/team, permanent bundle availability, App Store Connect app and EAS project; separately authorize signing/upload. Existing Personal Team/dev installation unchanged |
| P0 | Account/privacy and store requirements | Finalize policy/support URLs, Supabase email/account disclosure, provider sharing/retention, account deletion/access policy, App Privacy declarations, screenshots/icon/metadata and review credentials |
| P0 | Consolidated TestFlight acceptance | Verify exact signed build: keychain auth/restart/revoke/offline, cloud consent, one account quota/error path, reminder permission and one native action/recurring progression. Reuse unaffected Expo Go evidence; do not repeat long overnight tests unnecessarily |
| P1 | Dependency compatibility | Review/accept the remaining build-only moderate risk and seven SDK recommendations against final signed build, or approve a compatible targeted patch batch. No force downgrade/major override |
| P1 | Operations | Configure alert recipients, durable unresolved-request monitoring, backup restore drill, key rotation, provider hard spend cap and retention/replay-tombstone strategy; establish who handles blocked cloud requests |
| P2 | Further scale | Higher-throughput budget aggregates and provider-specific automated uncertain-request resolution, only when measured need/provider support exists. No feature-scope expansion |

Native SecureStore requires a new native candidate; this batch cannot be delivered to an old development binary as JavaScript-only authentication support. Offline task behavior remains compatible. No change to reminder scheduling policies, app SQLite schema, signing identities or existing data.

---
# LifePilot v1.0 release foundation — 19 December 2026

**Release status: NOT ready for App Store submission.** This batch implements local foundations; production authentication/quotas, deployment, distribution identity and signed-build acceptance remain gates. Targets remain readiness 25 December and submission 26 December, with public release subject to Apple approval. No commit, push, upload, purchase, signing change, app reinstall or data reset was performed.

## Implemented in this batch

- Preserved existing Phase 2 work. See `RELEASE_STAGING_INVENTORY.md`: staging candidates and documentation privacy-review holds, not a commit or staged checkpoint. Credentials, personal SQLite snapshots, screenshots, generated native output and caches remain excluded. Historical Markdown reports and the backend are also excluded from EAS build uploads; no upload was performed.
- `scripts/apply-swift-patch.cjs` applies the existing reviewed patch during `npm ci`, detects an already-applied patch and fails on upstream drift. No broad SDK upgrade. Clean install and clean iOS prebuild succeeded; generated entitlements contain no APNs entitlement.
- `app.config.js` keeps development defaults untouched. Production requires an explicit distinct bundle ID and HTTPS gateway endpoint. `eas.json` prepares Release/store and Release/simulator profiles, pinned to the validated Node 24.22.2 runtime (`.nvmrc`). Existing Personal Team settings are not replaced. Recommend **com.amitdhanik.lifepilot** as the permanent production identifier, subject to owner approval and Apple availability checks. Keep **com.amitdhanik.lifepilot.dev** for the existing installation. Different IDs and Expo Go have separate sandboxes; this does not migrate their data.
- Targeted compatible lockfile security updates: cross-spawn 7.1.2, shell-quote 1.12.0, ws 7.5.15/8.23.3, terser 5.51.4, node-forge 1.4.5. Critical/high findings are removed. Expo was not downgraded.
- Proposal metadata migration 13 binds confirmations to client-captured task revisions. Task update/status/delete SQL supports compare-and-swap; same-task UI mutations serialize independently of hydration and other tasks. A session-scoped persisted claim prevents overlapping confirmations, while stable create IDs survive retry/reload (including legacy pending creates). Legacy mutations without revision evidence fail safely and require a fresh request. Snooze retry target time and occurrence persist in local proposal JSON, and queued Snooze/recurring completion check current task state. A task edit already persisted before a later failure may require a fresh proposal; it must not overwrite a newer user edit on retry.
- Cloud AI is off by default through additive migration 12. Settings explicitly asks permission to share messages and minimal task summaries with RouterHub and its AI provider, supports revocation, and cancels active requests where possible. Consent is checked before network transmission; local commands remain independent. Revocation cannot recall data already sent. Production has no LAN/localhost fallback. Provider credentials never enter the client bundle.
- Cloud context excludes descriptions, categories/priorities, full reminder metadata, notification identifiers and ledger/history records. Text/history/task counts are bounded. Updates preserve local-only task fields and reminder overrides rather than erasing fields the provider did not see. Cloud assistance is not authorized to silently complete a recurring series through a full-task update.
- Gateway strict nested payloads, request/context/output byte limits, output-token cap, overall deadline/disconnect cancellation, bounded concurrency and pruned local rate limits; generic errors and no provider-body logging. Client errors no longer instruct users to configure a Mac. Production gateway startup **fails closed** until verified authentication and durable budget admission exist. Detailed design, deployment inputs, conservative timeout billing treatment and hosting recommendation: `backend/RELEASE.md`. Docker packaging is preparatory, not a publicly deployable service.
- Release logging no longer prints caught task/storage exception objects. Existing development-only controls remain guarded; development diagnostics are not disguised as production features.

## Validation evidence

Evidence is local and ignored: `.local/release-foundation/`. Final counts and artifact outcomes are recorded in `RELEASE_VALIDATION.md`; do not substitute earlier Phase 2 passes for this batch. Real-device V7/V8 notification results remain historical Expo Go evidence, not TestFlight results.

The release-mode JS export contained none of the labels “Development testing override”, “Enable accelerated follow-ups” or “Inspect all notifications”. This supports dead-code exclusion; a signed production UI inspection is still required.

A clean source snapshot excluded user databases, credentials and generated ios/android. It was installed and prebuilt without modifying the working native project. `npm ci --prefix` initially failed with a directory-name lockfile diagnostic; running `npm ci` from the actual clean working directory passed. No lockfile downgrade was used to hide the failure.

## Dependency disposition and compatibility

Post-fix audit: **0 critical, 0 high, 3 moderate, 0 low**. The remaining minimatch advisory propagates to @expo/fingerprint and expo; it is not three separate native runtime flaws. Minimized gateway requests do not invoke this build tooling. Build/fingerprint glob processing remains exposed to malicious build inputs. A supported compatible backport or separately reviewed Expo/fingerprint update is preferable to an unreviewed minimatch major override. Do not use `npm audit fix --force` (it proposed Expo 52).

| Finding | Reachability in this repository | Disposition |
|---|---|---|
| cross-spawn — critical | Expo spawn/CLI and React Native development tools. Reported batch/argument issue concerns Windows process invocation; not an iOS runtime path or this Mac's shell path. | Updated within major 7; no production exception needed. |
| shell-quote — critical | React development tooling command construction. It is not used by the HTTP gateway or deterministic task commands. Untrusted command text remains a build/development risk. | Updated within major 1. |
| ws — high | Metro, Expo CLI/tunnel and React development tools; the gateway uses Node HTTP rather than a ws server. A reachable development WebSocket server can still be resource-exhausted. | Both installed major lines patched. |
| terser — moderate | Metro minification/build pipeline, including production bundle generation; source-map content exposure is a build-artifact concern. | Patched; production export passed. |
| node-forge — low | Expo CLI signing/certificate tooling; not provider credential handling in the gateway. | Compatible patched release installed; no signing assets changed. |
| minimatch / @expo/fingerprint / expo — three moderate package findings | One transitive build/fingerprint glob path, not three independent mobile defects. | Retained for compatible remediation review; no forced Expo downgrade or unreviewed major override. |

Expo Doctor: **19/20 passed**, dependency check remains open:

| Package | Installed | Doctor recommendation |
|---|---|---|
| expo | 58.0.24 | ~58.1.4 |
| expo-router | 58.0.31 | ~58.1.1 |
| react-native-screens | 4.30.1 | ~4.31.0 |
| expo-notifications | 58.1.9 | ~58.1.12 |
| expo-sqlite | 58.0.16 | ~58.0.19 |
| expo-status-bar | 58.0.5 | ~58.0.6 |
| react-native | 0.88.1 | 0.88.2 |

Xcode reports 26.3; the selected simulator build SDK reports 26.2. A generated native build and a signed device archive are distinct acceptance checks. Preserve the reviewed Swift patch until upstream compatibility is verified. Record/pin the chosen EAS image after a successful distribution build; `auto` is currently preparatory, not a promise of immutable infrastructure.

## Reminder limitations — truthful v1.0 behavior

Automatic follow-ups are planned ahead within a **48-hour horizon**, subject to a **48-request app scheduling budget**, daily automatic allowance, spacing, quiet hours, per-task policy and fairness. Initial reminders and manual snoozes have priority and are not charged as automatic attempts. Existing native requests may fire without JS reopening; requests beyond the horizon require replenishment. iOS decides actual delivery and may delay/suppress notifications. Elapsed ledger reservations are attempts, **not confirmed deliveries**.

An unfinished recurring occurrence remains pending/overdue. The next occurrence advances after explicit completion and reconciliation; the app does not silently mark missed occurrences complete or guarantee an indefinitely repeating daily alert while untouched. Seven-day unattended integration uses real isolated SQLite and simulated native requests, then reopens/reconciles to verify bounded spacing, no duplicates and preservation of the unfinished occurrence. It is not a seven-day physical delivery test.

Historical undated attempts cannot reconstruct exact daily delivery history. A caller timeout requests cancellation only for HTTP; the notification lane never force-releases unresolved native work. Hydration remains independent. Expo Go evidence cannot prove standalone signing, on-device speech, terminated-app native behavior or App Store distribution.

## Remaining release gates

| Priority | Item and current state | Next action / dependency | Owner action |
|---|---|---|---|
| P0 | Cloud gateway public admission absent; production deliberately blocked | Select managed auth, implement JWT/session lifecycle and durable transactional per-user/global quota reservations, abuse controls, readiness/alerts; validate concurrent replicas, retries and ambiguous billing | Approve auth/hosting/region, retention and spending ceilings; approve deployment separately |
| P0 | Distribution identity and App Store Connect/EAS project not verified | Approve permanent ID, verify paid Developer membership, create store record and configure distribution build; no Personal Team assumption | Apple account/membership, agreements, identifier availability and signing approval |
| P0 | Final signed device/archive/TestFlight not validated | Build exact release with approved inputs, inspect entitlements/privacy manifest and complete one consolidated acceptance session | Approve signing/upload separately; participate in TestFlight session |
| P0 | Privacy policy, support URL, App Privacy declarations and store assets incomplete | Publish truthful policy covering AI provider/retention/consent/deletion, support contact, final icon/screenshots/metadata; confirm encryption/compliance answers | Owner/legal/privacy decisions and App Store forms |
| P1 | Seven Expo Doctor alignment warnings; clean unsigned native build passes | Review compatible SDK patch alignment or document the tested version decision before the signed release candidate | Approval only if changes exceed this targeted batch |
| P1 | Moderate build-tool dependency advisories | Compatible backport or supported fingerprint/Expo update with clean-build regression | Review documented risk if deferring |
| P1 | Local data deletion/retention and crash/operational support need final review | Explain soft deletion, conversation clearing and sandbox separation; define user deletion/support process, crash reporting and alert ownership without payload collection | Approve retention and monitoring service if needed |
| P1 | Accessibility/iPad/onboarding/permission-denial and release UX acceptance | Include in one TestFlight session; no new redesign | Consolidated acceptance |
| P2 | Advanced memory, integrations, sync, subscriptions, Android, indefinite unattended recurrence | Deferred; not part of this batch | Separate future scope approval |

## Consolidated TestFlight session (once gates are ready)

1. Install the approved TestFlight variant alongside existing development/Expo Go installations. Confirm identity, startup without Metro, local task creation/editing and restart persistence. Do not uninstall or reset existing apps; expect separate databases.
2. With cloud AI off, confirm deterministic commands and offline reminders. Review consent, opt in with a synthetic prompt, check authenticated errors/quota exhaustion and revocation while a request is pending. Confirm no debug controls or developer-specific errors.
3. Create a proposal, edit that task independently, and confirm the old proposal: it must refuse. Confirm one new valid proposal with repeated taps/retry. Verify occurrence-specific assistant Snooze retains its target and does not affect a later occurrence.
4. Because the artifact is now standalone and the queued Snooze guard changed, verify one initial → Snooze → Done sequence and one recurring occurrence advancing without consuming the next. Check foreground/restart, allowance preservation and unrelated requests. Do not repeat the previous lengthy Expo Go follow-up campaign unless behavior differs.
5. Check on-device voice with permission denial/fallback, production privacy/support links, large text/VoiceOver and supported iPad layout. Record exact build and outcomes. No physical verification for this batch is currently claimed.

## Schedule from the resumed date

- **19 December:** local foundation and evidence; review P0 decisions.
- **20–21:** authenticated admission/quotas and approved private hosting setup in parallel with Apple membership/identity, policy/support and assets.
- **22:** production endpoint and supported native archive; fault-injection/operational checks.
- **23:** one consolidated TestFlight acceptance session; fix only regressions.
- **24:** validate fixes, finalize privacy/metadata/screenshots and release checklist.
- **25:** go/no-go against P0 gates. No launch promise while a P0 remains.
- **26:** owner-approved App Store submission only if gates pass; review timing and year-end availability are not guaranteed.
