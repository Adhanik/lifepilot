> **Batch 4 current guidance (25 December):** RELEASE_STAGING_SETUP.md and RELEASE_PRIVACY.md at repository root supersede the historical paid-staging/account-deletion proposals below. Cloud deletion is now implemented locally; migration002, runtime/worker grants, stable ACCOUNT_HMAC_SECRET and hosted acceptance are required. Staging is Free/invitation-only; production enrollment stays disabled until approved. See RELEASE_BATCH4_VALIDATION.md. No public production enablement, signing or Apple upload occurred.

# LifePilot v1.0 store and TestFlight preparation — 25 December 2026

Preparation only; no App Store Connect changes, signing or upload performed.

## Identity and EAS

- Production recommendation: `com.amitdhanik.lifepilot`, subject to owner approval/Apple availability; displayed name **LifePilot**, version **1.0.0**.
- Existing installation remains `com.amitdhanik.lifepilot.dev`; its data is not migrated or overwritten.
- Staging recommendation: `com.amitdhanik.lifepilot.staging`, separate app name **LifePilot Staging** and URL scheme `lifepilot-staging`. Availability not checked/registered.
- `eas.json` now has staging (internal Release, preview environment) and staging-simulator profiles in addition to existing production/release-simulator. Separate environment variables select IDs/auth/gateway endpoints; invalid or colliding IDs fail configuration. No hardcoded production Team or new signing identity.
- Required EAS public inputs: APP_VARIANT, environment-specific bundle ID, incrementing LIFEPILOT_BUILD_NUMBER, EXPO_PUBLIC_AI_GATEWAY_URL ending `/v1/assistant`, EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. No provider/database/admin secrets in EAS mobile variables.
- Production profile is for App Store/TestFlight. Internal staging distribution may require registered device UDIDs; staging-simulator does not validate physical signing. `image:auto` still needs a recorded/pinned successful EAS image before final reproducibility claim.

## Permission and capability review

Existing microphone purpose: “LifePilot uses your microphone to transcribe reminders on this device. Audio is not saved.” Existing speech purpose: “LifePilot uses on-device speech recognition for reminders.” Both match current required-on-device/non-persisted audio implementation. Denial/unavailable recognition must retain typed input.

Notifications use the standard iOS permission prompt and local interactive categories; remote APNs/background remote notifications stay disabled. No contacts, calendar, location or tracking permission is introduced. Inspect final native privacy manifests/required-reason APIs and release binary, not just app.json. SecureStore inclusion requires the updated native build. Keep existing development signing untouched until owner authorizes distribution setup.

## Draft metadata (review before use)

- Name: LifePilot
- Subtitle: Tasks, reminders & follow-ups
- Primary category recommendation: Productivity
- Promotional text: “Plan everyday tasks, set local reminders and manage follow-ups. Supported commands work on your device, with optional cloud AI when you choose to share.”
- Description draft: “LifePilot helps you organize tasks and reminders with clear confirmation before changes. Create reminders by typing or using on-device voice recognition where supported. Use Done, Snooze and Still Pending actions, recurring tasks, follow-up preferences and quiet hours. Core task management and supported local assistant commands work offline. Optional cloud AI requires access, sign-in and permission to share context. Cloud usage is limited and subject to shared service availability. iOS notification delivery is best-effort; automatic follow-ups are scheduled within a bounded horizon and may require reopening LifePilot to replenish future requests.”
- Keywords draft: tasks,reminders,planner,assistant,productivity,followup,organize
- Price: Free. No in-app purchases, subscriptions or ads in approved scope.

Do not advertise guaranteed notifications, indefinite unattended recurrence, unlimited AI, cloud sync, advanced memory, universal voice availability or blanket zero retention. Invitation-only cloud access must be disclosed in review notes/marketing or replaced with an approved public enrollment implementation before claiming universal access.

## Required owner-supplied fields/assets

Legal seller/copyright, support contact and functional support URL, published privacy policy URL, cloud account deletion entry point/URL where applicable, countries/availability, age-rating questionnaire answers, export-compliance answers, approved production provider/model, reviewer-accessible OTP account/inbox arrangement, and final App Privacy answers. Paid Apple Developer membership and App Store Connect roles are required; no Personal Team distribution assumption.

Existing icon assets are inputs, not an App Store validation result. Validate the generated 1024px icon (including transparency rules) and current App Store Connect requirements against the exact candidate. Supply current required iPhone screenshots; current supportsTablet=true also requires appropriate iPad experience/screenshots or a deliberate separately reviewed support decision. Use synthetic tasks only—never upload screenshots of existing personal databases or development diagnostics. No screenshots were fabricated or uploaded in this batch.

## Consolidated acceptance and submission gate

Use RELEASE_DISTRIBUTION_STEPS.md. One signed TestFlight session covers cloud OTP/refresh/keychain/revocation/deletion, consent/offline behavior, five-request/shared-budget behavior using controlled staging settings, one local notification action and recurring occurrence progression, permission denial and absence of debug controls. Use fixture/provider test doubles for budget exhaustion instead of spending $20. Do not repeat unaffected long overnight Expo Go tests, but do not treat Expo Go as standalone acceptance.

Before submission: hosted acceptance, deletion/retention closure, precise signed artifact, store assets and privacy answers, remaining dependency/Doctor disposition, operational owner and rollback readiness. Upload/TestFlight/submission require separate approval. The December 26 target is conditional; year-end public availability depends on Apple review.

References: [Expo iOS submission](https://docs.expo.dev/submit/ios/), [App Privacy](https://developer.apple.com/app-store/app-privacy-details/), [App Review guidelines](https://developer.apple.com/app-store/review/guidelines/).
