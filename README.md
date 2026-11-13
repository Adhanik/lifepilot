# LifePilot

A calm, cross-platform personal life manager built with Expo, React Native, TypeScript, and Expo Router.

## Milestone 2

LifePilot now stores tasks locally with Expo SQLite. Create, edit, complete, reopen, and softly delete tasks; manage active, waiting, and completed states; and view accurate task data on Home and Tasks. All task operations work offline and survive app restarts.

## Milestone 3

Local reminders are independent of task due dates. Configure one-time, relative, custom, daily, weekly, monthly, or selected-weekday reminders. Snooze for 15 minutes, one hour, or tomorrow. Recurring reminders use one bounded native schedule at a time and are reconciled on app launch.

Notification permission is requested only when enabling a reminder. If denied, the task remains saved and the reminder stays unscheduled. Settings shows notification status and links to iPhone Settings.

### Platform limitations

- iOS schedules are best-effort, not exact alarms; Focus, power state, and system policy can affect delivery.
- One-time notifications cannot reschedule themselves while the app is terminated. The next recurring occurrence is scheduled after notification interaction or at the next app launch/reconciliation.
- No server push or background infrastructure is used. A production development build is recommended for native notification-action testing; local notifications are available in Expo Go SDK 58.
- The database remains authoritative; notification IDs are an implementation detail.

Life Inbox remains a task list. The Assistant has a deterministic local parser for task/reminder creation and edits, persisted conversation drafts, and an optional local AI gateway. Accounts, synchronization, and remote push are not implemented.

## Run locally

```bash
npm install
npm start
```

Open the project in Expo Go on an iPhone connected to the same network as your Mac. If local discovery is blocked, run `npm start -- --tunnel`.

### Node certificate trust on this Mac

The local npm/Expo network requests need the macOS public root-certificate bundle. `npm start` supplies this bundle to Expo's Node process with `NODE_EXTRA_CA_CERTS`; it does not disable TLS verification or alter system trust settings. The bundle is stored in the ignored `.local/` directory.

To regenerate the public bundle without accessing private keys:

```bash
npm run certificates:setup
```

Use `npm run start:standard` instead if you do not need this local certificate workaround.

## Validate

```bash
npx tsc --noEmit
CI=1 npm test
npx expo-doctor
```

For the iOS reminder E2E command and artifacts, see `.maestro/README.md`. Development and safety conventions are in `AGENTS.md`.

See `LIFEPILOT_PLAN.md` for the approved architecture and development roadmap.
