import { useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { Button, Card } from '@/components/ui';
import { FollowupMode, FollowupSettings } from '../followup-policy';
import { colors, radii, spacing, typography } from '@/theme';

const modes: { value: FollowupMode; description: string }[] = [
  { value: 'gentle', description: 'One reminder at the scheduled time. No automatic repeats.' },
  { value: 'balanced', description: 'One follow-up after an hour if the task is still pending.' },
  { value: 'persistent', description: 'Periodic follow-ups within quiet hours and your daily limit.' },
];
export function FollowupSettingsCard({ settings, onSave }: { settings: FollowupSettings; onSave: (settings: FollowupSettings) => Promise<void> }) {
  const [expanded, setExpanded] = useState(false);
  const [timePicker, setTimePicker] = useState<'start' | 'end' | null>(null);
  const [saving, setSaving] = useState(false);
  function save(next: FollowupSettings) {
    if (saving) return;
    setSaving(true);
    void onSave(next).catch(() => Alert.alert('Settings not saved', 'Your previous follow-up settings are still active. Please try again.')).finally(() => setSaving(false));
  }
  function quietTime(kind: 'start' | 'end', value?: Date) {
    setTimePicker(Platform.OS === 'android' ? null : timePicker);
    if (!value) return;
    const time = `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
    save({ ...settings, quietHours: { ...settings.quietHours, [kind === 'start' ? 'start' : 'end']: time } });
  }
  return <Card muted style={styles.card} testID="followup-settings">
    <Text style={typography.subheading}>Follow-up mode</Text>
    <Text style={typography.bodySmall}>Choose how LifePilot checks in on unfinished reminders.</Text>
    {modes.map((mode) => <View key={mode.value} style={styles.mode}><ModeChoice label={mode.value[0].toUpperCase() + mode.value.slice(1)} selected={settings.mode === mode.value} disabled={saving} testID={`followup-mode-${mode.value}`} onPress={() => save({ ...settings, mode: mode.value })} /><Text style={typography.caption}>{mode.description}</Text></View>)}
    <Button label={expanded ? 'Hide quiet hours & limits' : 'Quiet hours & limits'} variant="secondary" testID="followup-advanced" onPress={() => setExpanded(!expanded)} />
    {expanded ? <View style={styles.advanced}>
      <Text style={typography.bodySmall}>Automatic follow-ups wait until quiet hours end. Explicit reminders and manual snoozes keep your chosen time.</Text>
      {(['start', 'end'] as const).map((kind) => <View key={kind}><Text style={typography.label}>QUIET HOURS {kind === 'start' ? 'START' : 'END'}</Text><Button label={kind === 'start' ? settings.quietHours.start : settings.quietHours.end} variant="secondary" testID={`quiet-${kind}`} onPress={() => setTimePicker(kind)} /></View>)}
      {timePicker ? <DateTimePicker value={timeValue(timePicker === 'start' ? settings.quietHours.start : settings.quietHours.end)} mode="time" display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={(_, date) => quietTime(timePicker, date)} /> : null}
      {settings.mode === 'persistent' ? <>
        <Text style={typography.label}>FOLLOW-UP INTERVAL</Text><View style={styles.choices}>{[60, 120, 240].map((hours) => <ModeChoice key={hours} label={`${hours / 60}h`} selected={settings.persistentIntervalMinutes === hours} onPress={() => save({ ...settings, persistentIntervalMinutes: hours })} />)}</View>
        <Text style={typography.label}>DAILY NOTIFICATION LIMIT</Text><Text style={typography.caption} testID="persistent-limit-description">Initial reminders and automatic follow-ups share this daily limit. Manual snoozes are extra.</Text><View style={styles.choices}>{[1, 3, 5, 10].map((limit) => <ModeChoice key={limit} label={String(limit)} selected={settings.dailyNotificationLimit === limit} onPress={() => save({ ...settings, dailyNotificationLimit: limit })} />)}</View>
      </> : null}
      <Text style={typography.caption}>Times use {settings.quietHours.timezone}. Reaching the daily limit stops automatic follow-ups; no backlog is carried forward.</Text>
    </View> : null}
  </Card>;
}
function timeValue(value: string) { const [hour, minute] = value.split(':').map(Number); const date = new Date(); date.setHours(hour, minute, 0, 0); return date; }
function ModeChoice({ label, selected, onPress, disabled, testID }: { label: string; selected: boolean; onPress: () => void; disabled?: boolean; testID?: string }) { return <Pressable accessibilityRole="radio" accessibilityState={{ selected, disabled }} testID={testID} disabled={disabled} onPress={onPress} style={[styles.choice, selected && styles.selected]}><Text style={[styles.choiceText, selected && styles.selectedText]}>{label}</Text></Pressable>; }
const styles = StyleSheet.create({ card: { gap: spacing.sm, marginBottom: spacing.lg }, mode: { gap: spacing.xs }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }, choice: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, selected: { backgroundColor: colors.primarySoft, borderColor: colors.primary }, choiceText: typography.bodySmall, selectedText: { color: colors.primary, fontWeight: '600' }, advanced: { gap: spacing.sm } });
