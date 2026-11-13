# LifePilot development guide

Read the current code and `git status` before editing. `LIFEPILOT_PLAN.md` is roadmap context, not proof of implementation. For Expo APIs, use the SDK 58 documentation: https://docs.expo.dev/versions/v58.0.0/.

## Architecture

- Expo/React Native/TypeScript with Expo Router. `app/` contains the five tabs and task forms; `app/_layout.tsx` owns SQLite and `TaskProvider`.
- `src/features/tasks/`: task model, SQLite repository, shared task state, forms/cards. Task rows are the source of truth; deletion is soft.
- `src/features/reminders/`: reminder persistence, occurrence calculations, local notifications, and reconciliation. The database is authoritative; native notification IDs are metadata.
- `src/features/assistant/`: deterministic local parser, persisted conversations/drafts, confirmation and duplicate/operation guards. Optional backend requests use `backend/`; no provider keys in the app.
- `src/data/migrations/`: sequential `PRAGMA user_version` migrations. Preserve existing data and never reset/migrate a database merely to test.

## Commands

Run from the repository root:

```sh
npm start                    # Certificate-aware Expo launcher; TLS stays enabled
npx tsc --noEmit             # TypeScript check
CI=1 npm test                # All Node unit tests
npx expo-doctor              # Expo configuration/dependency checks
```

`npm start -- --localhost --port 8086` is suitable for simulator E2E. Use `npm run certificates:setup` only if the ignored local public CA bundle is missing. Do not disable TLS verification.

## E2E

`.maestro/reminder-persistence.yaml` tests Assistant creation, native date/time pickers, repeated taps, task date/time, and persistence across an Expo Go restart. `.maestro/README.md` has the complete invocation, artifacts, and dedicated-simulator instructions. This checkout's ignored tools are:

```sh
export JAVA_HOME="$PWD/.local/maestro-tools/jdk-21.0.13+9/Contents/Home"
export PATH="$JAVA_HOME/bin:$PATH"
MAESTRO=.local/maestro-tools/maestro/bin/maestro
DEVICE=6CE60CAB-D836-4599-B3D8-C62B1B2B6182
METRO_PORT=8086
```

Each run retains a unique reminder. Verify exactly one matching non-deleted row with read-only SQLite access; never clear the app or simulator to make a test pass. A development build is preferable for reliable native notification-action testing.

## Conventions and safety

- Make focused changes, preserve existing work, and add tests near the relevant module. Use stable testIDs for automation; avoid screenshots or full large logs when text artifacts suffice.
- Notifications are best-effort and never complete tasks automatically. UI waits time out after five seconds, but native operations stay serialized until they settle; late completion is reconciled without scheduling a replacement. A native promise that never settles can still hold later notification work, but must not block task persistence.
- Do not delete/reset databases, uninstall the app, erase simulator data, reinstall dependencies unnecessarily, or overwrite unrelated changes.
- Do not commit, push, or perform destructive/system-wide operations without explicit authorization. Keep `.local/`, `.env`, credentials, and generated native directories out of commits.
