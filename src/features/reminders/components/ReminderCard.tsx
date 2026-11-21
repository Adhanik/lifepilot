import { Alert, StyleSheet, Text, View } from 'react-native';
import { Button, Card } from '@/components/ui';
import { Task } from '@/features/tasks/task-model';
import { useTasks } from '@/features/tasks/TaskContext';
import { useEffect, useState } from 'react';
import { getNotificationPermission } from '../notification-service';
import { reminderStatus } from '../reminder-state';
import { colors, spacing, typography } from '@/theme';

export function ReminderCard({ task, disableActions = false }: { task: Task; disableActions?: boolean }) {
  const { reminders, snooze, actOnReminder } = useTasks();
  const [permissionGranted, setPermissionGranted] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const blocked = disableActions || busy;
  async function act(action: 'done' | 'snooze15' | 'stillPending') {
    if (blocked) return;
    setBusy(true); setResult(null);
    try {
      const outcome = await actOnReminder(task.id, action);
      setResult(outcome.message);
      Alert.alert(outcome.status === 'processed' ? 'Reminder updated' : 'Reminder not changed', outcome.message);
    } catch {
      Alert.alert('Reminder not updated', 'The action could not be saved. Your existing task data has been preserved. Please try again.');
    } finally { setBusy(false); }
  }
  useEffect(() => { void getNotificationPermission().then((result) => setPermissionGranted(result.granted)); }, []);
  const reminder = reminders[task.id];
  if (!reminder) return null;
  const next = reminder.nextAt ? new Date(reminder.nextAt).toLocaleString() : 'Not scheduled';
  return <Card style={styles.card}>
    <Text style={typography.subheading}>{reminder.snoozedUntil ? 'Snoozed until' : 'Next reminder'}</Text><Text style={styles.next} testID="reminder-next-time">{next}</Text>
    {reminder.snoozedUntil ? <Text style={typography.caption}>This snooze changes only the current occurrence. Your repeating schedule is unchanged.</Text> : null}
    <Text style={typography.caption}>{reminder.recurrence === 'once' ? 'One time' : reminder.recurrence === 'weekdays' ? 'Selected weekdays' : `Every ${reminder.recurrence.replace('ly', '')}`}</Text>
    {reminder.status !== 'scheduled' ? <Text style={styles.warning}>{reminderStatus(reminder, permissionGranted)}</Text> : null}
    {result ? <Text style={styles.result} testID="reminder-action-result">{result}</Text> : null}
    {disableActions ? <Text style={styles.warning}>Save changes before completing, snoozing, or marking this reminder still pending. These actions use the saved schedule, not your unsaved edits.</Text> : <Text style={styles.caption}>Done completes the current saved occurrence. It does not save unsaved edit changes.</Text>}
    {task.status !== 'completed' ? <View style={styles.actions}>
      <Button label={busy ? 'Updating…' : 'Done'} testID="reminder-done" disabled={blocked} style={styles.action} onPress={() => void act('done')} />
      <Button label="Still pending" testID="reminder-still-pending" variant="secondary" disabled={blocked} style={styles.action} onPress={() => void act('stillPending')} />
      <Button label="Snooze 15 min" testID="reminder-snooze15" variant="secondary" disabled={blocked} style={styles.action} onPress={() => void act('snooze15')} />
      <Button label="Snooze 1 hour" variant="secondary" disabled={blocked} style={styles.action} onPress={() => void snooze(task.id, '1h')} />
      <Button label="Tomorrow" variant="secondary" disabled={blocked} style={styles.action} onPress={() => void snooze(task.id, 'tomorrow')} />
    </View> : null}
  </Card>;
}
const styles = StyleSheet.create({ card: { gap: spacing.sm }, next: { ...typography.body, color: colors.primary }, caption: { ...typography.caption, color: colors.textSecondary }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }, action: { flexGrow: 1 }, warning: { ...typography.caption, color: colors.accent }, result: { ...typography.caption, color: colors.primary } });
