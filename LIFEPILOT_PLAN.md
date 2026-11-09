# LifePilot Architecture and Development Plan

## 1. Product vision

LifePilot is a production-oriented, cross-platform AI personal life manager for iOS and Android. It helps people capture intentions, remember commitments, manage responsibilities, and follow through on unfinished tasks.

The dependable task manager is the source of truth. AI is a constrained interface to it, not an autonomous owner of application state. Keep costs low, favor simple reliable solutions, and prioritize a working physical-iPhone application over building all infrastructure upfront.

## 2. Product scope and behavior

### Core capabilities

- Natural-language text capture and manual task creation.
- One-time, recurring, deadline-based, and contextual follow-up reminders.
- Lifecycle states: Captured, Planned, In Progress, Waiting, Paused, Completed, Cancelled.
- Home dashboard for today’s tasks, routines, important deadlines, and pending follow-ups.
- Life Inbox for unscheduled intentions and someday goals.
- Conversational AI for task creation, progress updates, and queries.
- Quick actions: Complete, Snooze, In Progress, Waiting, Reschedule.
- Contextual task memory, activity history, and relationships between intentions.
- AI-suggested long-term preferences requiring user approval before saving.
- Configurable morning and evening briefings.
- Authentication, privacy controls, memory inspection/editing/deletion, and data deletion.
- Reliable reminder scheduling with explicit missed/ignored-reminder handling.

### Non-negotiable behavior

- The assistant is helpful but not intrusive.
- Notifications never automatically complete tasks; delivery does not imply that a reminder was seen.
- Ignored reminders remain unresolved and visible as pending/overdue follow-ups.
- AI cannot invent task progress. Only explicit or validated user-confirmed actions change progress.
- Follow-up schedules and task mutations use deterministic application logic.
- Ambiguous dates and significant AI-proposed changes require confirmation.
- Confirmation is required for cancellation, bulk changes, recurrence replacement, preference saving, and changes affecting multiple tasks.
- Ordinary task management works when the AI provider is unavailable.

## 3. Technology and architecture decisions

### Stack

- React Native, Expo, TypeScript, and npm.
- Expo Router for file-based navigation.
- Expo Go for initial UI development; Expo development builds for native functionality and notification testing; TestFlight later.
- Expo SQLite as the future authoritative client data store for local-first task management.
- Supabase Auth and PostgreSQL for production accounts and synchronization, with Row Level Security.
- Expo Notifications for local notifications, later coordinated with server scheduling and push delivery.
- One backend AI coordinator using an OpenAI-compatible API; provider credentials remain server-side.
- Private GitHub repository, `main` branch, pull requests, and separate planning/review passes.
- One Cline coding agent initially; no multi-agent orchestration. Keep modules suitable for later specialist agents.

### Application boundaries

```text
React Native screens and feature UI
  -> Application services: lifecycle, recurrence, reminders, briefings, AI commands
  -> Local repositories and Expo SQLite
  -> Synchronization outbox and server reconciliation
  -> Notification adapters

Supabase Auth/PostgreSQL/RLS
  -> Edge Functions: AI proxy, due-reminder dispatch, maintenance
  -> OpenAI-compatible provider and Expo push/APNs
```

Business rules belong in testable application/domain services, not React components, notification handlers, database triggers, or AI prompts. Expo Router route files compose screens rather than contain business logic.

### Future data and consistency model

Planned entities include Task, TaskOccurrence, Reminder, FollowUp, Activity, TaskLink, TaskMemory, Preference, PreferenceProposal, BriefingSettings, OutboxMutation, and AIOperation. These are future designs, not Milestone 1 deliverables.

- Recurring task templates materialize occurrences so each completion, skip, or ignored instance is auditable.
- One lifecycle transition service serves UI, AI, and notification actions.
- Completing/cancelling work resolves future reminders without erasing history.
- Local SQLite commits are immediate; a durable outbox handles sync retries.
- Stable client IDs, optimistic server versions, idempotency keys, and visible conflict handling protect mutations.
- Store instants in UTC while retaining IANA timezone/local-date intent; test DST and timezone changes.

### Reminders

The database, not the OS scheduler, is the source of truth. Future implementation coordinates on-device notifications with server due-reminder dispatch. Reconciliation runs after changes, sync, sign-in, foregrounding, and timezone changes. It cancels obsolete alerts, schedules a near-term local window, manages push tokens, and deduplicates delivery. Push/local delivery is best-effort, not safety-critical alarm reliability.

### AI and privacy

The single coordinator returns an answer, structured operation proposal, clarification request, or preference proposal. Strict schemas, allow-listed operations, confirmation previews, deterministic execution, and idempotency protect state. The model never writes directly to Supabase or schedules notifications.

Send only necessary context to a low/zero-retention provider where available. Use RLS, secure session storage, backend-only AI secrets, redacted logs, documented retention, and deletion/export controls. Memory and preferences remain inspectable and editable.


## 4. Intended project structure

```text
lifepilot/
├── app/                         # Expo Router routes
├── src/
│   ├── features/                # tasks, dashboard, inbox, assistant, etc.
│   ├── domain/                  # future entities and transition rules
│   ├── application/             # future use-case services
│   ├── data/                    # future SQLite, repositories, migrations, sync
│   ├── integrations/            # future Supabase, notifications, AI
│   ├── components/              # shared UI primitives
│   ├── theme/
│   ├── config/
│   └── utils/
├── supabase/                    # future migrations and functions
├── tests/
├── docs/
└── .github/workflows/
```

Do not introduce repositories, service locators, global state, API clients, or database abstractions before actual features require them.

## 5. Development roadmap

| Milestone | Scope and exit criteria | Physical-iPhone validation |
|---|---|---|
| 0. Foundation | Tooling, TypeScript, lint/tests, environment handling, CI, version-control conventions as needed. | Launch, reload, navigation, configuration checks. |
| **1. App shell** | **Approved detailed plan below: Expo/Router, five screens, reusable visual system, Expo Go, Git/GitHub preparation.** | **Launch in Expo Go and test all screens.** |
| 2. Persistence/lifecycle | SQLite, repositories, states, quick actions, activity history; data survives restart. | Offline task edits, all transitions, force-close/reopen. |
| 3. Dashboard/Inbox/recurrence | Projections, someday inbox, recurring templates/occurrences, timezone tests. | Routine occurrence completion and dashboard grouping. |
| 4. Development build/reminders | Local notifications, permissions, deep links, snooze/reschedule, overdue reconciliation. | Background/terminated app, reboot, denied permission, ignored alerts; taps never complete tasks. |
| 5. Auth/sync | Supabase Auth, RLS, secure sessions, outbox, conflicts, migration/deletion/export. | Airplane mode, reinstall/sign-in, concurrent edits, cross-user isolation. |
| 6. AI commands | Backend proxy, schemas, confirmations, fallback, redacted logs. | Ambiguous requests, previews, outages, retries, verified activity history. |
| 7. Memory/preferences | Inspect/edit/delete memory, relationships, approval-based preferences. | Reject/approve/delete proposals and verify AI context changes. |
| 8. Briefings/server reminders | Deterministic briefings, settings, optional AI prose, push dispatch and deduplication. | Timezone changes, stale tokens, missed briefings, offline behavior. |
| 9. Release hardening | Accessibility, recovery, privacy, backup/load checks, Android smoke test, TestFlight preparation. | End-to-end offline/online, VoiceOver, Dynamic Type, deletion/outage tests. |

Each milestone requires appropriate domain/repository tests and a short manual-device checklist. iPhone is primary; preserve Android compatibility and smoke-test it at major boundaries.

## 6. Approved Milestone 1 plan

### Scope

Only:

- Create an Expo + React Native + TypeScript project using npm.
- Configure Expo Router.
- Create Home, Tasks, Life Inbox, Assistant, and Settings as five primary tabs.
- Establish a clean reusable visual design system.
- Run successfully on a physical iPhone using Expo Go.
- Initialize Git and prepare for a private GitHub repository.

### Explicitly out of scope for Milestone 1

- Supabase, authentication, AI APIs, cloud synchronization, notification scheduling, and database schemas/persistence.
- Working task creation/editing or conversational AI; displayed tasks are static presentation content.
- Development builds, TestFlight, native notification testing, complex state management, and unnecessary abstractions.
- Dark mode is not required; controls must not imply unavailable functionality works.

### Mac prerequisites

- Supported macOS with administrator access.
- Node.js 22 LTS with npm and Git (Apple Command Line Tools if needed).
- GitHub account able to create a private repository.
- Physical iPhone with Expo Go installed and a supported iOS version.
- Mac and iPhone on the same Wi-Fi for the standard launch; local-network/firewall permission for Node/Terminal.
- VS Code recommended, not required. No Xcode, Expo account, global Expo CLI, Watchman, CocoaPods, Supabase CLI, Apple Developer account, or GitHub CLI required.

### Proposed commands (not yet executed)

```bash
node --version
npm --version
git --version
git config --global user.name
git config --global user.email
```

Configure missing Git identity, then from the desired parent directory:

```bash
npx create-expo-app@latest lifepilot --template blank-typescript
cd lifepilot
npx expo install expo-router expo-linking expo-constants expo-status-bar react-native-safe-area-context react-native-screens @expo/vector-icons
npx tsc --noEmit
npx expo-doctor
npx expo start -c
```

Use `npx expo start --tunnel` if local-network discovery fails. Initialize and commit:

```bash
git init
git branch -M main
git add .
git commit -m "chore: initialize LifePilot app shell"
git status
```

After creating an empty private GitHub repository named `lifepilot` without a README/license/gitignore:

```bash
git remote add origin https://github.com/YOUR_GITHUB_USERNAME/lifepilot.git
git push -u origin main
```

### Milestone 1 files

```text
app/
├── _layout.tsx                  # Root providers/navigation
└── (tabs)/
    ├── _layout.tsx              # Five-tab navigator and styling
    ├── index.tsx                # Home
    ├── tasks.tsx                # Tasks
    ├── inbox.tsx                # Life Inbox
    ├── assistant.tsx            # Assistant placeholder
    └── settings.tsx             # Settings placeholder
src/
├── components/ui/
│   ├── Screen.tsx               # Safe-area/scrolling layout
│   ├── Card.tsx
│   ├── SectionHeader.tsx
│   └── Badge.tsx
└── theme/
    ├── colors.ts
    ├── spacing.ts
    ├── typography.ts
    └── index.ts
```

Use the generator’s package/TypeScript/gitignore/assets files. Configure Router entry/plugin and LifePilot URL scheme in `package.json`/`app.json`; update README if needed. Screen content stays in route files until logic warrants extraction.

Presentation: Home has a welcome/daily summary and upcoming/follow-up placeholders; Tasks has status/list presentation; Life Inbox presents unscheduled/someday intentions; Assistant explains AI is not connected; Settings groups clearly disabled/future options.

### iPhone launch/test procedure

1. Install/update Expo Go and connect Mac/iPhone to the same Wi-Fi.
2. Run `npx expo start -c`.
3. Scan the terminal QR code with the iPhone Camera and open in Expo Go, or select the discovered local server in Expo Go. Allow local-network access.
4. Test all tabs, scrolling, layout, readability, background/reopen, and reload via the developer menu.
5. If VPN/firewall/isolated Wi-Fi prevents connection, restart with `npx expo start --tunnel`.

### Milestone 1 acceptance criteria

- Expo, React Native, TypeScript, npm, and Expo Router are configured correctly.
- `npx tsc --noEmit` succeeds and `npx expo-doctor` has no unresolved configuration issues.
- All five tabs open the correct screens reliably without crashes.
- Shared screen/card/typography/spacing/color/badge primitives provide a consistent calm visual hierarchy.
- Safe areas are respected, common iPhone widths have no horizontal overflow, long content scrolls, and light mode is complete.
- Placeholder controls do not suggest backend functionality is active.
- The app launches/reloads in Expo Go on the physical iPhone.
- No excluded backend, AI, sync, notification, or database functionality is present.
- Git uses `main`, has a clean initial commit, excludes secrets/environment files, and is ready to push to an empty private GitHub repository.

## 7. Key risks and deferred product decisions

- **Notifications:** platform scheduling limits, stale/duplicate alerts, reboots, permissions, and best-effort push require reconciliation and in-app overdue recovery.
- **Offline/sync:** out-of-order/duplicate writes and concurrent edits require durable outbox, idempotency, versioning, and conflict UX.
- **Privacy:** protect tokens, enforce RLS, minimize AI context, redact logs, and verify retention/deletion.
- **AI:** malformed output, invented progress, ambiguity, replay, and outages require schemas, confirmation, validation, idempotency, and manual fallback.
- **Time/recurrence:** explicitly test DST, timezone changes, all-day dates, midnight, and month-end behavior.

Before later milestones, decide anonymous/local-only account policy, whether contextual reminders include location (MVP recommendation: time/event conditions only), exact deadline/date semantics, AI provider/retention, multi-device conflict expectations, briefing delivery preferences, and deletion retention details. Defer location reminders, collaboration, attachments, complex intention graphs/vector search, broad integrations, autonomous agents, and platform-specific extras unless separately approved.

## 8. Implementation control

This document records planning approval only for Milestone 1’s defined scope. No application implementation has been performed as part of saving this document. Later infrastructure and features require their corresponding milestone work; do not expand Milestone 1 beyond the approved scope.

