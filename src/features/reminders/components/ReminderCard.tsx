import { Alert, StyleSheet, Text, View } from 'react-native';
import { Button, Card } from '@/components/ui';
import { Task } from '@/features/tasks/task-model';
import { useTasks } from '@/features/tasks/TaskContext';
import { useEffect, useState } from 'react';
import { getNotificationPermission } from '../notification-service';
import { reminderStatus } from '../reminder-state';
import { colors, spacing, typography } from '@/theme';

export function ReminderCard({ task }: { task: Task }) {
  const { reminders, snooze } = useTasks();
  const [permissionGranted, setPermissionGranted] = useState(true);
  useEffect(() => { void getNotificationPermission().then((result) => setPermissionGranted(result.granted)); }, []);
  const reminder = reminders[task.id];
  if (!reminder) return null;
  const next = reminder.nextAt ? new Date(reminder.nextAt).toLocaleString() : 'Not scheduled';
  return <Card style={styles.card}>
    <Text style={typography.subheading}>{reminder.snoozedUntil ? 'Snoozed until' : 'Next reminder'}</Text><Text style={styles.next}>{next}</Text>
    {reminder.snoozedUntil ? <Text style={typography.caption}>This snooze changes only the current occurrence. Your repeating schedule is unchanged.</Text> : null}
    <Text style={typography.caption}>{reminder.recurrence === 'once' ? 'One time' : reminder.recurrence === 'weekdays' ? 'Selected weekdays' : `Every ${reminder.recurrence.replace('ly', '')}`}</Text>
    {reminder.status !== 'scheduled' ? <Text style={styles.warning}>{reminderStatus(reminder, permissionGranted)}</Text> : null}
    <View style={styles.actions}>
      <Button label="Snooze 15 min" variant="secondary" style={styles.action} onPress={() => void snooze(task.id, '15m').catch(() => Alert.alert('Could not snooze', 'Please try again.'))} />
      <Button label="Snooze 1 hour" variant="secondary" style={styles.action} onPress={() => void snooze(task.id, '1h')} />
      <Button label="Tomorrow" variant="secondary" style={styles.action} onPress={() => void snooze(task.id, 'tomorrow')} />
    </View>
  </Card>;
}
const styles = StyleSheet.create({ card: { gap: spacing.sm }, next: { ...typography.body, color: colors.primary }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm }, action: { flexGrow: 1 }, warning: { ...typography.caption, color: colors.accent } });
