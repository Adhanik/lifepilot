# Reminder persistence on iOS

Use a dedicated iOS simulator with Expo Go installed. Open LifePilot once and
dismiss Expo Go's first-run developer menu. Keep the same Metro URL throughout
a run. From the project root, start Metro in a separate terminal.

```sh
npm start -- --localhost
```

Run with Maestro and Java 21 available. Supply the dedicated simulator UUID
and the port Metro printed. Each run creates a uniquely titled test reminder
in that simulator's SQLite database and retains it after restarting Expo Go.
For this checkout's ignored Java 21 and Maestro installation:

```sh
export JAVA_HOME="$PWD/.local/maestro-tools/jdk-21.0.13+9/Contents/Home"
export PATH="$JAVA_HOME/bin:$PATH"
MAESTRO=.local/maestro-tools/maestro/bin/maestro
DEVICE=6CE60CAB-D836-4599-B3D8-C62B1B2B6182
METRO_PORT=8086
```

Otherwise set `MAESTRO=maestro` and use your own `DEVICE` and `METRO_PORT`.

```sh
run_id=LP$(uuidgen | tr -d '0-9-' | cut -c1-12)
artifacts=".local/e2e/$run_id"
mkdir -p "$artifacts"
"$MAESTRO" --device "$DEVICE" test \
  --debug-output "$artifacts" --test-output-dir "$artifacts" \
  -e "EXPO_URL=exp://127.0.0.1:$METRO_PORT" \
  -e "TASK_TITLE=$run_id" \
  .maestro/reminder-persistence.yaml > "$artifacts/console.log" 2>&1
```

Read the console log and Maestro's failure screenshot and command diagnostics
in that run's artifact directory. The prompt uses the app's local Assistant
parser. The flow confirms tomorrow in the date picker and confirms the time
picker selection, taps Create three times, and checks the task title and selected
time before and after an Expo Go restart. The `LP` prefix and random suffix avoid
similar-title duplicate alerts from retained test reminders. A passing flow also
needs an external read-only SQLite check that the unique title has exactly one
non-deleted task row.
