# Batch 2 checkpoint review — 21 December 2026

The historical 148-path inventory below was reviewed against the checkout. Private remote verified through GitHub API. Checkpoint `b8d344b` contains 126 reviewed source/test/configuration and sanitized release-document paths, pushed to `codex/release-v1.0-hardening`; no force push/main merge. Twenty-two historical documentation paths were held locally for personal-data/privacy review, not discarded. A bounded secret-pattern scan returned zero matches. Current Batch 2 additions are separately reviewed before staging; generated builds, local SQL snapshots/test clusters, credentials and signing material remain excluded. Full-history secret audit is not claimed.

---
# Release checkpoint staging inventory — 19 December 2026

Repository: `/Users/amitdhanik/lifepilot`; remote: `https://github.com/Adhanik/lifepilot.git`.

Inventory only: no `git add`, commit, push, reset or discard performed. Preserve all pre-existing modifications. The initial reported 117 status entries include whole untracked directories; the expanded per-file inventory below is not directly comparable to that count.

Source/test/config candidates belong in the eventual reviewed checkpoint. Documentation must be reviewed for physical-device identifiers, personal task examples and local paths before staging or publishing. Existing historical reports remain untouched. Application fixtures are synthetic; local SQLite snapshots, screenshots and build logs stay ignored in `.local/`.

Exclude all credentials, `.env` files except reviewed examples, `.local`, node_modules, generated ios/android, provisioning/certificates, databases, native build outputs and caches. `.gitignore`, `.easignore` and `.dockerignore` protect the build/upload boundary; do not override these exclusions.

Expanded current changed/untracked files: 148. High-confidence working-file secret-pattern matches: 0. This is a bounded scan, not a full Git-history secret audit. Never infer absence of secrets solely from filename exclusions.

Unchanged tracked inputs (including the reviewed Swift patch, existing migrations, backend prompt/schema and launch scripts) remain required; this is the inventory of additions/modifications to that existing repository, not a replacement file set. Historical Markdown and backend files are excluded from future EAS build uploads. No original source is discarded.

| File | Git status | Review disposition |
|---|---|---|
| `.dockerignore` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.easignore` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/README.md` | ` M` | DOCUMENTATION: owner/privacy review before publication |
| `.maestro/acceptance-settings.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/dismiss-native-diagnostic.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/expo-go-voice-fallback.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/increment-4d-creation.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/increment-4d-native-state.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/increment-4d-recurring-snooze.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/native-reminder-actions.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/native-reminder-persistence.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/phase2-followup-diagnostics.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/phase2-lifecycle-acceptance.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/redesign-deep-link-delete.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/redesign-product.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/redesign-recurring.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/redesign-screens.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/refinement-history.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/refinement-large-assistant.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/refinement-quick-sheet.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/refinement-review.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/refinement-screens.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/refinement-small.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/release-cloud-consent.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/scheduling-status-diagnostics.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.maestro/task-hydration-restart.yaml` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `.nvmrc` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `INCREMENT_4D_REPORT.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `LIFEPILOT_PLAN.md` | ` M` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_ACCEPTANCE_DEC6.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_COMPLETION_REVIEW_DEC12.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_FINAL_STABILIZATION_DEC12.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_HYDRATION_VALIDATION_DEC8.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_LIFECYCLE_VALIDATION_DEC14.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_MIDNIGHT_INVESTIGATION_DEC7.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_MIDNIGHT_VALIDATION_DEC7.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_RECONCILIATION_INVESTIGATION_DEC13.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_SCHEDULING_INVESTIGATION_DEC10.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_SCHEDULING_VALIDATION_DEC10.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_TASK_VISIBILITY_INVESTIGATION_DEC8.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_V2_DIAGNOSTICS_DEC6.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_V7_VALIDATION_DEC16.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_V8_CLOSURE_DEC16.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PHASE2_VALIDATION_RESUME_DEC6.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `PROJECT_HANDOVER.md` | ` M` | DOCUMENTATION: owner/privacy review before publication |
| `README.md` | ` M` | DOCUMENTATION: owner/privacy review before publication |
| `RELEASE_READINESS.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `RELEASE_STAGING_INVENTORY.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `RELEASE_VALIDATION.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `UI_REFINEMENT_REPORT.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `UI_VOICE_VERIFICATION.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `app.config.js` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `app.json` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `app/(tabs)/_layout.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `app/(tabs)/inbox.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `app/(tabs)/index.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `app/(tabs)/settings.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `app/(tabs)/tasks.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `app/_layout.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `app/settings/preferences.tsx` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `app/tasks/new.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `app/voice.tsx` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `backend/Dockerfile` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `backend/RELEASE.md` | `??` | DOCUMENTATION: owner/privacy review before publication |
| `backend/http.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `backend/request-policy.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `backend/request-policy.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `backend/server.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `eas.json` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `package-lock.json` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `package.json` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `scripts/apply-swift-patch.cjs` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/components/ui/Button.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/components/ui/EmptyState.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/components/ui/IconButton.tsx` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/components/ui/QuickAddButton.tsx` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/components/ui/Screen.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/components/ui/SectionHeader.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/components/ui/useReducedMotion.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/data/migrations/010_notification_requests.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/data/migrations/011_automatic_followup_policy.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/data/migrations/012_cloud_consent.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/data/migrations/013_proposal_revision.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/data/migrations/index.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/assistant/AssistantScreen.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/assistant/ReminderDraftCard.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/assistant/action-executor.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/assistant/assistant-client.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/assistant/cloud-client.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/assistant/cloud-consent.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/assistant/conversation-repository.test.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/assistant/conversation-repository.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/assistant/release-safety.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/action-navigation.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/completion-recovery.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/components/FollowupModeExplanation.tsx` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/components/FollowupModeSelector.tsx` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/components/FollowupSettingsCard.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/components/ReminderCard.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/components/ReminderFields.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/development-followup.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/early-completion-integration.test.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/followup-engine.test.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/followup-engine.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/followup-policy.test.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/followup-policy.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/followup-presentation.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/followup-presentation.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/followup-repository.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/followup-test-database.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/global-followup-plan.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/midnight-integration.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/native-notification-timeout.test.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/native-notification-timeout.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/notification-action-processor.test.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/notification-action-processor.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/notification-permission.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/notification-permission.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/notification-service.integration.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/notification-service.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/operation-monitor.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/reliability-integration.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/reminder-model.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/reminder-repository.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/reminder-state.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/settings-save.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/settings-save.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/reminders/useActionScreen.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/TaskContext.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/components/DueDateTimeFields.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/components/QuickReminderSheet.tsx` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/components/TaskCard.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/components/TaskForm.tsx` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/date-label.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/projected-order.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/quick-reminder.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/quick-reminder.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/refinement.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/task-hydration.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/task-mutation-guard.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/task-mutation-guard.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/task-repository.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/tasks/task-utils.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/voice/native-recognition.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/voice/voice-pipeline.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/voice/voice-session.test.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/features/voice/voice-session.ts` | `??` | SOURCE / TEST / CONFIG CANDIDATE |
| `src/theme/colors.ts` | ` M` | SOURCE / TEST / CONFIG CANDIDATE |
