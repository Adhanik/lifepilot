> **Batch 4 current guidance (25 December):** RELEASE_STAGING_SETUP.md and RELEASE_PRIVACY.md at repository root supersede the historical paid-staging/account-deletion proposals below. Cloud deletion is now implemented locally; migration002, runtime/worker grants, stable ACCOUNT_HMAC_SECRET and hosted acceptance are required. Staging is Free/invitation-only; production enrollment stays disabled until approved. See RELEASE_BATCH4_VALIDATION.md. No public production enablement, signing or Apple upload occurred.

# Privacy and account lifecycle preparation — 25 December 2026

**Draft for owner review, not a published policy or completed deletion feature.** Complete controller/legal contact, support/privacy URLs, approved vendor/model and retention choices before public launch. No user data was deleted in this batch.

## Verified implementation and accurate disclosure

| Data | Actual behavior / repository evidence | Disclosure / open decision |
|---|---|---|
| Tasks, descriptions, reminders, occurrences, settings and notification ledger | Local SQLite (`src/data/migrations`, task/reminder repositories); no task sync endpoint | App/device storage, potentially included in OS backups. Do not promise cloud-backup exclusion or end-to-end encryption |
| Assistant messages/drafts | Local conversations/messages repository persists text | Clearing cloud consent is not deletion of conversation history. Ordinary task deletion sets `deleted_at`: hidden/soft-deleted rows remain in SQLite |
| Cloud AI context, only after consent | `assistant-client.ts`: message, timezone/current time, up to 8 recent turns and 50 task IDs/titles/statuses/due dates/time flags/revisions | Sent through authenticated gateway to RouterHub/provider. Task description fields and notification ledger are not appended, but free text can contain any personal/sensitive information |
| Voice | `native-recognition.ts`: requiresOnDeviceRecognition=true, recording persist=false | No external audio transmission is implemented. Supported-device availability varies; typed fallback remains. Resulting text can be saved as a task/message and shared with cloud AI if submitted with consent |
| Cloud identity | Supabase email OTP, verified account ID/session; SecureStore device-only/unlocked credentials | Email and auth/network metadata reach Supabase and SMTP operator. Account optional for local features. Keychain credentials may survive app uninstall; uninstall is not a reliable account/keychain erasure procedure |
| Gateway accounting | Subject/session/request IDs, payload fingerprint, times, costs/usage/state in server-only PostgreSQL | Linked/pseudonymous, **not anonymous**. No prompt/output storage in gateway code. No automated deletion/retention purge currently implemented; rows remain until controlled policy exists |
| Logs | Application emits generic status/duration and DB/settlement failure events, not raw prompts/tokens | Hosting/Auth/email providers can retain IPs/security/access records. Verify their configured retention before publishing any precise duration |
| Tracking/ads/payments | No advertising/subscription/tracking integration added | Do not invent analytics collection or claim “no data collected” while cloud auth/content is used. Audit the final release binary and configured services before submitting App Privacy answers |

RouterHub's current API policy says its own layer does not persist API prompts and removes account-level identifiers before inference, but content itself can identify a person. End-to-end prompt/output zero-retention coverage is conditional on the selected model's ZDR badge; metadata/billing/security records are separate. **The production model, badge and downstream terms are unverified**, so LifePilot must not advertise blanket zero retention, no training or complete anonymization. [RouterHub privacy](https://routerhub.si/privacy).

Selecting Singapore does not mean every support/log/email/inference processor stays there. Supabase describes processing outside the project region for some operational purposes. Obtain appropriate terms and disclose international processing. [Supabase residency FAQ](https://supabase.com/legal/privacy-resources/data-residency-and-transfers-faq).

## Draft user-facing disclosure (facts only)

“LifePilot stores your tasks, reminders and conversation history in its on-device database. Supported reminder commands work without an account or cloud AI. Voice transcription uses on-device recognition where available; LifePilot does not save or upload voice audio.

Cloud AI is optional. If you sign in and enable sharing, your message, recent conversation context and selected task information are sent through LifePilot's gateway to RouterHub and the selected inference provider. Anything you type into messages may be shared. Cloud sign-in shares your email with Supabase and our email-delivery provider. We retain account-linked request and usage records to control access, prevent abuse and manage spending.

Turning cloud AI off stops new assistant requests and attempts to cancel active requests. It cannot recall information already transmitted. Signing out revokes a cloud session; it does not delete your account or local tasks. Provider retention depends on the approved services/model and applicable requirements.”

Do not publish until the deletion mechanism, retention text, named production processors and contact/rights process are completed. Existing consent text must be versioned/re-consented if shared data or processor scope materially changes.

## Account deletion requirements and proposed implementation boundary

Current UI offers sign-out, not deletion. Apple requires in-app initiation for apps supporting account creation, including automatic accounts; support-email-only is inappropriate for this ordinary productivity app. A deletion can take reasonable time if clearly explained and confirmed. Invitation-only access must not be assumed to exempt the complete account lifecycle. [Apple deletion guidance](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion).

Prepare next targeted implementation, not a destructive script in this batch:

1. An easy-to-find “Delete cloud account” action, fresh authentication and explicit confirmation. State whether local tasks will be retained; default to preserving them, with any local-data deletion a separate explicit choice. Avoid tying access to unrelated offline reminders to login.
2. Durably record an idempotent deletion request and disable the principal under the existing admission lock first. Deny old sessions immediately; new-account enrollment must honor the deletion tombstone. Stop new cloud requests and clear keychain credentials after durable acknowledgement; network failure must not falsely report completion.
3. A privileged server-only worker deletes the managed Auth user and associated unnecessary personal records, with resumable status/confirmation. Never put a Supabase admin secret into the app or normal gateway role. Deleting the Auth user alone does not necessarily invalidate existing JWTs immediately; principal disablement/revocation remains necessary.
4. Preserve only justified minimal spend totals/replay protection until their approved expiry. Current per-subject request FK and unresolved provider work require a designed anonymized aggregate/tombstone step before deleting identity rows; simple cascading deletion could reset quotas and erase spend. Do not label a disabled account “deleted”.
5. Handle provider deletion requests where supported, finite backup expiry, and restore-time tombstone replay. Confirm completion to the user; do not promise erasure of every vendor record immediately. Test concurrent requests, lost response/retry, expired credentials, partial worker failure and restore.

No deletion endpoint, worker, UI or retention purge is implemented yet. This remains a release blocker for a public cloud-account offering. No existing account/database was altered to demonstrate deletion.

## Proposed retention decisions — not current guarantees

- Account/email: while account active, then delete on an acknowledged request subject to justified exceptions.
- Operational content-free logs: propose 14 days; configure vendor retention and verify feasibility.
- Settled per-request metadata: propose 90 days, then unlink/remove personal fields while preserving required aggregate accounting and replay protection. Requires implementation and review; current code retains rows.
- Uncertain requests: retain until billing outcome resolved; establish periodic operator review and a bounded resolution policy rather than silently claiming indefinite retention is legally justified.
- Daily backups: chosen Supabase Pro standard has 7-day backup access; confirm deletion aging and restore procedures. SMTP content retention is separate (Resend currently lists 30 days); do not promise 14 days everywhere.

Owner must approve actual retention purposes/durations and relevant legal obligations. These are proposed controls, not legal conclusions or deployed retention jobs.

## App Store privacy worksheet

Conservatively prepare Contact Info/email and Identifiers/user ID for cloud account functionality; User Content for submitted messages/task context; Usage Data for request/token accounting; Diagnostics for collected performance/security information. Determine linked-to-user status and all purposes from final deployments. Cloud free-text can include sensitive content; review its classification rather than assuming field names make it non-sensitive. No advertising tracking is designed, but verify third-party settings. On-device-only data and transient processing have specific Apple definitions; do not check “Data Not Collected” without completing this worksheet and provider review. [Apple App Privacy](https://developer.apple.com/app-store/app-privacy-details/).
