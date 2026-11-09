import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Reminder, ReminderInput, RecurrenceType } from '../reminder-model';
import { requestNotificationPermission } from '../notification-service';
import { Button, Card } from '@/components/ui';
import { colors, radii, spacing, typography } from '@/theme';

export function ReminderFields({ reminder, hasDueTime, onChange }: { reminder?: Reminder; hasDueTime: boolean; onChange: (input: ReminderInput | null) => void }) {
  const [enabled, setEnabled] = useState(!!reminder);
  const [offset, setOffset] = useState(reminder?.offset ?? 'due');
  const [customAt, setCustomAt] = useState(reminder?.customAt ? new Date(reminder.customAt) : new Date());
  const [recurrence, setRecurrence] = useState<RecurrenceType>(reminder?.recurrence ?? 'once');
  const [weekdays, setWeekdays] = useState(reminder?.weekdays ?? [1, 3, 5]);
  const [showCustom, setShowCustom] = useState(false);
  function update(next: Partial<ReminderInput>) { onChange({ offset, customAt: customAt.toISOString(), recurrence, weekdays, ...next }); }
  async function toggle() {
    if (!enabled) {
      const permission = await requestNotificationPermission();
      if (!permission.granted) { Alert.alert('Notifications are off', 'Enable notifications in iPhone Settings > LifePilot > Notifications. Your task will still be saved without a reminder.'); return; }
    }
    setEnabled(!enabled);
    onChange(enabled ? null : { offset, customAt: customAt.toISOString(), recurrence, weekdays });
  }
  return <>
    <View style={styles.headingRow}><Text style={styles.label}>REMINDER</Text><Pressable accessibilityRole="switch" accessibilityState={{ checked: enabled }} onPress={() => void toggle()}><Text style={styles.toggle}>{enabled ? 'On' : 'Off'}</Text></Pressable></View>
    {enabled ? <>
      {!hasDueTime && offset !== 'custom' ? <Text style={styles.warning}>Choose a due date with a time, or use a custom reminder time.</Text> : null}
      <View style={styles.choices}>{([['due', 'At due time'], ['15m', '15 min before'], ['1h', '1 hour before'], ['1d', '1 day before'], ['custom', 'Custom']] as const).map(([value, label]) => <Choice key={value} label={label} selected={offset === value} onPress={() => { setOffset(value); update({ offset: value }); }} />)}</View>
      {offset === 'custom' ? <Card style={styles.custom}><Button variant="secondary" label={customAt.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} onPress={() => setShowCustom(!showCustom)} />{showCustom ? <><DateTimePicker value={customAt} mode="datetime" display="spinner" onChange={(_, date) => { if (date) { setCustomAt(date); update({ customAt: date.toISOString() }); } }} /><Button label="Confirm reminder time" onPress={() => setShowCustom(false)} /></> : null}</Card> : null}
      <Text style={styles.label}>REPEATS</Text><View style={styles.choices}>{([['once', 'One time'], ['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['weekdays', 'Selected days']] as const).map(([value, label]) => <Choice key={value} label={label} selected={recurrence === value} onPress={() => { setRecurrence(value); update({ recurrence: value }); }} />)}</View>
      {recurrence === 'weekdays' ? <View style={styles.choices}>{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((label, day) => <Choice key={day} label={label} selected={weekdays.includes(day)} onPress={() => { const next = weekdays.includes(day) ? weekdays.filter((item) => item !== day) : [...weekdays, day]; setWeekdays(next); update({ weekdays: next }); }} />)}</View> : null}
      <Text style={styles.note}>{reminder?.nextAt ? `Next reminder: ${new Date(reminder.nextAt).toLocaleString()}` : 'Reminder will be scheduled when you save this task.'}</Text>
    </> : <Text style={styles.note}>No reminder will be scheduled automatically.</Text>}
  </>;
}
function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) { return <Pressable accessibilityRole="radio" accessibilityState={{ selected }} onPress={onPress} style={[styles.choice, selected && styles.selected]}><Text style={[styles.text, selected && styles.selectedText]}>{label}</Text></Pressable>; }
const styles = StyleSheet.create({
  headingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.md }, label: typography.label,
  toggle: { ...typography.subheading, color: colors.primary }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: { padding: spacing.sm, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, selected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  text: typography.bodySmall, selectedText: { color: colors.primary, fontWeight: '600' }, warning: { ...typography.bodySmall, color: colors.accent }, note: typography.bodySmall, custom: { gap: spacing.sm },
});
