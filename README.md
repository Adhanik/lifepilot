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
- No server push or background infrastructure is used. Local notifications and category APIs are available on iOS in Expo Go SDK 58, but LifePilot's action buttons and response delivery in Expo Go have not been physically verified. Use a development build for that verification.
- Done, Snooze, and Still pending actions open LifePilot. Expo Notifications does not deliver responses to killed apps when actions disable foreground launch; this project therefore enables it. Processing happens after JavaScript and SQLite initialize.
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

## Optional local iOS development build

The existing `npm start` + Expo Go workflow remains available. A separate development build is recommended for testing notification buttons under LifePilot's own bundle identity. This checkout has Xcode 26.3 and CocoaPods 1.17.0; no paid Expo service is needed for a local build.

No development client or signing settings are installed automatically. To prepare and build yourself:

```sh
npx expo install expo-dev-client
npx expo run:ios --device
```

Connect and unlock the iPhone, trust the Mac, and enable Developer Mode. In the generated Xcode project's Signing & Capabilities, select your personal Apple account and allow automatic signing. The configured bundle ID is `com.lifepilot.app`; change it if that ID is already registered to someone else. Xcode may ask you to register the device and trust its developer certificate on the iPhone. Free personal-team provisioning generally has a short (typically seven-day) expiry and device/app limits; rebuilding can renew it. TestFlight requires paid Apple Developer Program enrollment and is not required here.

After installation, run `npm start -- --localhost` and open LifePilot from the development client's launcher. Keep the original Expo Go installation intact. The development build has its own app container/database; do not uninstall either app to transfer or recover data. The `ios/` directory is generated and ignored.

### Native queue recovery

Native calls remain strictly serialized. A caller can receive a five-second timeout, but the queue must not release while the native promise is unresolved: releasing it could overlap native operations or schedule a duplicate. A permanently hung native operation therefore requires restarting the native app process; startup reconciliation compares SQLite with native pending requests before scheduling. No polling, unsafe timeout release, or replacement scheduling is used.

## Validate

```bash
npx tsc --noEmit
CI=1 npm test
npx expo-doctor
```

For the iOS reminder E2E command and artifacts, see `.maestro/README.md`. Development and safety conventions are in `AGENTS.md`.

See `LIFEPILOT_PLAN.md` for the approved architecture and development roadmap.
