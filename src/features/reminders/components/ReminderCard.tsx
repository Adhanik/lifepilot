import { nextReminderLabel, recurrenceLabel } from '../reminder-state';
import { readableSchedule } from "@/features/tasks/date-label";
import { Alert, StyleSheet, Text, View } from "react-native";
import { Button, Card } from "@/components/ui";
import { Task } from "@/features/tasks/task-model";
import { useTasks } from "@/features/tasks/TaskContext";
import { useEffect, useRef, useState } from "react";
import { getNotificationPermission } from "../notification-service";
import { reminderStatus } from "../reminder-state";
import { colors, spacing, typography } from "@/theme";

export function ReminderCard({
  task,
  disableActions = false,
}: {
  task: Task;
  disableActions?: boolean;
}) {
  const { reminders, snooze, actOnReminder } = useTasks();
  const [permissionGranted, setPermissionGranted] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const acting = useRef(false);
  const actionOccurrence = useRef(reminders[task.id]?.occurrenceKey);
  const occurrenceChanged = !!actionOccurrence.current && actionOccurrence.current !== reminders[task.id]?.occurrenceKey;
  const blocked = disableActions || busy || occurrenceChanged;
  async function act(action: "done" | "snooze15" | "stillPending") {
    if (blocked || acting.current) return;
    acting.current = true;
    setBusy(true);
    setResult(null);
    try {
      const outcome = await actOnReminder(task.id, action, actionOccurrence.current ?? undefined);
      setResult(outcome.message);
      Alert.alert(
        outcome.status === "processed"
          ? "Reminder updated"
          : "Reminder not changed",
        outcome.message,
      );
    } catch {
      Alert.alert(
        "Reminder not updated",
        "The action could not be saved. Your existing task data has been preserved. Please try again.",
      );
    } finally {
      acting.current = false;
      setBusy(false);
    }
  }
  async function extraSnooze(option: '1h' | 'tomorrow') {
    if (blocked || acting.current) return;
    acting.current = true; setBusy(true); setResult(null);
    try {
      await snooze(task.id, option, actionOccurrence.current ?? undefined);
      setResult('Snooze scheduled. Your task due date is unchanged.');
    } catch {
      setResult('The snooze notification could not be scheduled. Please try again.');
    } finally { acting.current = false; setBusy(false); }
  }
  useEffect(() => {
    void getNotificationPermission().then((result) =>
      setPermissionGranted(result.granted),
    );
  }, []);
  const reminder = reminders[task.id];
  if (!reminder) return null;
  const completed = task.status === "completed";
  const next = completed ? "This task is complete" : nextReminderLabel(reminder);
  return (
    <Card style={styles.card}>
      <Text style={typography.subheading}>
        {completed ? "Completed reminder" : "Notifications"}
      </Text>
      <Text style={styles.next} testID="reminder-next-time" accessibilityHint={reminder.notificationRefreshing ? "Previously verified schedule; checking for updates." : undefined}>
        {next}
      </Text>
      <Text style={typography.caption}>{recurrenceLabel[reminder.recurrence]}</Text>
      {!completed && reminder.recurrence !== 'once' && reminder.nextAt ? (
        <Text style={typography.caption}>Current occurrence {readableSchedule(reminder.nextAt)}</Text>
      ) : null}
      {reminder.recurrence !== 'once' && task.dueAt && task.dueAt !== reminder.nextAt ? (
        <Text style={typography.caption}>Series started {readableSchedule(task.dueAt)}</Text>
      ) : null}
      {result ? (
        <Text style={styles.result} testID="reminder-action-result">
          {result}
        </Text>
      ) : null}
      {occurrenceChanged ? (
        <Text testID="reminder-occurrence-changed" style={typography.caption}>This occurrence is complete or has changed. Reopen the task to act on its next occurrence.</Text>
      ) : completed ? null : disableActions ? (
        <Text style={styles.warning}>
          Save changes before completing, snoozing, or marking this reminder
          still pending. These actions use the saved schedule, not your unsaved
          edits.
        </Text>
      ) : (
        <Text style={styles.caption}>
          Done completes the current saved occurrence. It does not save unsaved
          edit changes.
        </Text>
      )}
      {task.status !== "completed" && !occurrenceChanged ? (
        <View style={styles.actions}>
          <Button
            label={busy ? "Updating…" : "Done"}
            testID="reminder-done"
            disabled={blocked}
            style={styles.action}
            onPress={() => void act("done")}
          />
          <Button
            label="Still pending"
            testID="reminder-still-pending"
            variant="secondary"
            disabled={blocked}
            style={styles.action}
            onPress={() => void act("stillPending")}
          />
          <Button
            label="Snooze 15 min"
            testID="reminder-snooze15"
            variant="secondary"
            disabled={blocked}
            style={styles.action}
            onPress={() => void act("snooze15")}
          />
          <Button
            label="Snooze 1 hour"
            variant="secondary"
            disabled={blocked}
            style={styles.action}
            onPress={() => void extraSnooze("1h")}
          />
          <Button
            label="Tomorrow"
            variant="secondary"
            disabled={blocked}
            style={styles.action}
            onPress={() => void extraSnooze("tomorrow")}
          />
        </View>
      ) : null}
    </Card>
  );
}
const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  next: { ...typography.body, color: colors.primary },
  caption: { ...typography.caption, color: colors.textSecondary },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  action: { flexGrow: 1 },
  warning: { ...typography.caption, color: colors.accent },
  result: { ...typography.caption, color: colors.primary },
});
