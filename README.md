# LifePilot

A calm, cross-platform personal life manager built with Expo, React Native, TypeScript, and Expo Router.

## Milestone 2

LifePilot now stores tasks locally with Expo SQLite. Create, edit, complete, reopen, and softly delete tasks; manage active, waiting, and completed states; and view accurate task data on Home and Tasks. All task operations work offline and survive app restarts.

Life Inbox and Assistant remain placeholders. AI, accounts, synchronization, reminders, recurrence, and notifications are not implemented.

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
npx expo-doctor
```

See `LIFEPILOT_PLAN.md` for the approved architecture and development roadmap.
