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

The Settings flow verifies Persistent mode, quiet-hours controls, and SQLite
persistence across restart, then restores Balanced:

```sh
"$MAESTRO" --device "$DEVICE" test \
  --debug-output "$artifacts" --test-output-dir "$artifacts" \
  -e "EXPO_URL=exp://127.0.0.1:$METRO_PORT" \
  .maestro/followup-settings.yaml > "$artifacts/settings-console.log" 2>&1
```

For an existing unique `TASK_TITLE`, the override flow selects Gentle, saves,
reopens, and restores Default. Keep it separate from the reminder flow so the
restored task title is known:

```sh
"$MAESTRO" --device "$DEVICE" test \
  --debug-output "$artifacts" --test-output-dir "$artifacts" \
  -e "EXPO_URL=exp://127.0.0.1:$METRO_PORT" -e "TASK_TITLE=$run_id" \
  .maestro/task-followup-override.yaml > "$artifacts/override-console.log" 2>&1
```

The in-app fallback flow exercises Snooze 15 minutes, Still pending (including a
repeated tap), an Expo Go restart, and Done. It does not interact with native
notification buttons. Run it with the same unique `TASK_TITLE` created by the
persistence flow, preferably before the original reminder time:

```sh
"$MAESTRO" --device "$DEVICE" test \
  --debug-output "$artifacts" --test-output-dir "$artifacts" \
  -e "EXPO_URL=exp://127.0.0.1:$METRO_PORT" -e "TASK_TITLE=$run_id" \
  .maestro/reminder-action-fallback.yaml > "$artifacts/actions-console.log" 2>&1
```



## Physical iPhone notification-action checklist

Use the development build after its signing setup is complete. Create a fresh
reminder for each native-action test, allow a few minutes for delivery, and keep
its original due date visible in the task editor. For every action, confirm that
LifePilot opens and shows either an accurate result or an error; do not infer
success merely because iOS displayed the button.

- [ ] **Permission:** allow notifications when enabling a reminder. Deliver one reminder, then deny permission in iOS Settings. Verify the task remains saved, the editor reports the permission issue, and in-app Still pending/Done remain usable.
- [ ] **Done:** long-press the delivered notification and tap Done. Verify only that occurrence completes, Home and Tasks refresh, and no follow-up for it remains. Reopen the task after restarting LifePilot.
- [ ] **Snooze:** tap Snooze. Verify the displayed next reminder is approximately 15 minutes later, the original task due date is unchanged, only one snoozed notification arrives, and automatic follow-ups do not fire during the snooze.
- [ ] **Still pending:** tap Still pending. Verify the task stays incomplete and its due date is unchanged. Gentle should not add an automatic repeat; Balanced/Persistent should follow their configured interval.
- [ ] **Foreground:** leave LifePilot open when the reminder arrives. Confirm the banner and that an action is processed once, with refreshed task state.
- [ ] **Background:** background LifePilot before delivery, then use each action. Verify the app opens, SQLite-backed state is refreshed, and no duplicate notification is created.
- [ ] **Terminated:** force-close LifePilot before delivery, then tap each action. This is supported only if the app opens and the action is visibly processed. Record any failure; never assume terminated-app JavaScript ran silently.
- [ ] **Repeated actions:** rapidly repeat the same in-app button and attempt to reuse an already handled native notification. Confirm no duplicate task, event, occurrence, or notification is created.
- [ ] **Recurrence:** complete one daily/weekly occurrence. Verify the original task remains active, the next occurrence is scheduled, and a stale action on the old notification does not change the new occurrence.
- [ ] **Quiet hours:** configure a quiet period spanning midnight and trigger Still pending near it. Verify any automatic follow-up is deferred to the configured end time, not emitted immediately.
- [ ] **Policies:** test Gentle, Balanced, and Persistent globally. Verify Gentle has no automatic repeat, Balanced has one, and Persistent stops at the daily limit. Repeat with a per-task override and confirm the override wins.
- [ ] **Restart:** after Snooze and Still pending, force-close and reopen LifePilot. Verify the task, original due date, occurrence state, follow-up settings, and per-task override persist, without duplicate scheduling.

Platform limits: notification delivery is best-effort; Focus and system power
policy can affect timing. Recurrence advancement depends on notification
interaction or app launch/reconciliation. No remote push or silent terminated-app
background processing is implemented. Expo Go local-notification behavior is not
a substitute for physical testing under LifePilot's development-build identity.

Read the console log and Maestro's failure screenshot and command diagnostics
in that run's artifact directory. The prompt uses the app's local Assistant
parser. The flow confirms tomorrow in the date picker and confirms the time
picker selection, taps Create three times, and checks the task title and selected
time before and after an Expo Go restart. The `LP` prefix and random suffix avoid
similar-title duplicate alerts from retained test reminders. A passing flow also
needs an external read-only SQLite check that the unique title has exactly one
non-deleted task row.
