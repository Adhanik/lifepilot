# LifePilot v1.0 privacy and deletion disclosure — Batch 4

Prepared25December2026 from the actual implementation. **Not published:** owner/controller name/contact, support/privacy URLs, approved model and final vendor settings must be supplied before App Store submission. This document supersedes the proposed deletion design in RELEASE_PRIVACY_BATCH3.md; prior reports remain historical evidence.

## User-facing disclosure

LifePilot keeps tasks, reminders, settings and assistant conversation history in its on-device SQLite database. Supported local commands/reminders do not require an account or internet. OS device backups may include app data. Ordinary task deletion is a soft deletion; it is not an immediate erase of all stored records.

Cloud AI is optional. With your consent, LifePilot sends your message, time/timezone, recent conversation context and limited task information through its gateway to RouterHub and the selected model provider. It may include up to8 recent turns and50 task summaries with titles, identifiers, status and due information. Task descriptions and notification history are not automatically appended; anything you type can still contain personal information. Turning sharing off stops new requests and attempts to cancel active ones, but cannot recall already transmitted information.

Optional cloud sign-in shares your email with Supabase and the configured email-delivery service. LifePilot stores the session in the platform Keychain, not app SQLite. Voice recognition requests on-device processing where supported; LifePilot does not save or upload voice audio. Transcribed text can be stored or sent as an assistant message with cloud consent.

LifePilot's gateway does not store prompts or model responses. It stores pseudonymous account/request identifiers, usage/cost/timing/state, a content fingerprint and a keyed email-derived abuse-prevention identifier. These are personal/pseudonymous records, not anonymous data. They prevent repeated paid retries and allowance resets. Creating another account does not necessarily grant fresh AI allowance. Cloud use is limited and may be unavailable when shared capacity/budget is exhausted.

## Delete your cloud account

In Settings → Cloud AI access → Delete cloud account, request a new email code, verify it, then type **DELETE** and confirm. Your cloud sharing is turned off. Once the gateway acknowledges the request, it blocks new cloud work for that account immediately. A retryable server worker removes the Supabase Auth user (hard deletion, including its managed sessions). The app signs out locally after durable acknowledgement. “Deletion requested” is different from “Your cloud account has been deleted”; use **Check cloud account deletion status** to confirm completion, including after restart or a lost connection.

Local tasks, reminders, conversations and settings are retained. Cloud account deletion does **not** erase your local database. No local-data erase feature is introduced by this batch. Signing out or uninstalling is not account deletion; Keychain state can survive uninstall. The protected deletion-status receipt remains on the device so you can check the outcome; it cannot authenticate AI requests.

Unnecessary session IDs, content fingerprints and original request IDs are scrubbed from settled accounting by the worker. Limited pseudonymous usage/security and deletion records remain for90days after deletion/settlement to preserve billing and prevent abuse, then the worker removes eligible records. Unresolved provider requests retain the minimal resolution evidence until their outcome is established, then normal retention applies; operator investigation must not be abandoned indefinitely. Active-account accounting is currently retained while the account exists. No blanket claim of automatic90-day purging for all active-account history is made.

Data already sent to independent processors follows their retention/rights processes. Backups and provider security records are not instantly erased by deleting the Auth user. Production must have scheduled processing and support escalation for delayed requests; the prepared service target is within24hours, not a measured hosted guarantee. Controller contact and a working rights/support route must be completed before publishing this policy.

## Verified vendor terms and configuration gates

| Processor | Verified public statement / relevance | Remaining confirmation |
|---|---|---|
| RouterHub / inference model | Its API policy says its own prompt/output layer does not persist API content. End-to-end ZDR depends on the selected model's badge; temporary inference caches and billing/security metadata are separate | Final model/badge, training/use terms and metadata duration unresolved; no universal zero-retention/no-training promise |
| Supabase | Free logs generally1day, Pro7days; Auth audit retention/settings and database audit table storage are separate. Pro backups7days | Confirm actual project logging, audit storage and backup expiry/deletion processing; project Singapore does not guarantee all support/log processing there |
| Render | Hobby dashboard logs7days; paid database backups depend on workspace (3/7days) | Inspect actual access logs, IP collection, secret redaction and any export destinations. No receipt in URL/query strings |
| Resend (recommended SMTP) | Sent email/log data retained30days on standard plans; individual sent-email deletion is not currently exposed. Data stored in the US | Use transactional SMTP only, tracking off. Do not enable Inboxes/AI processing. Explain international email processing; receipts/OTP delivery history may outlive Auth deletion |

Sources checked25December: [RouterHub privacy](https://routerhub.si/privacy), [Supabase logs](https://supabase.com/docs/guides/observability/logs), [Auth audit logs](https://supabase.com/docs/guides/auth/audit-logs), [Supabase backups](https://supabase.com/docs/guides/platform/backups), [Render logging](https://render.com/docs/logging), [Resend retention](https://resend.com/security/gdpr). Vendor documentation is not evidence that our unprovisioned deployment has these settings or that every processor has approved the requested retention period.

## App Store worksheet / publication gates

Disclose optional email/contact information, user identifiers, submitted user content, usage/accounting and any collected diagnostics with correct linkage/purposes. No ads, subscriptions, cross-app tracking, cloud task synchronization or advanced memory are implemented. Do not select “Data Not Collected” simply because core tasks are local. Complete the worksheet using final providers and signed binary. Account deletion is implemented locally but real hosted Auth/SMTP/worker and signed-device acceptance remain pending. [Apple deletion requirements](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion), [App Privacy](https://developer.apple.com/app-store/app-privacy-details/).
