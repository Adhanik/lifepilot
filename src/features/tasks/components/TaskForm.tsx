import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import DateTimePicker, { DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { categories, priorities, Task, TaskInput } from '../task-model';
import { useTasks } from '../TaskContext';
import { Button } from '@/components/ui';
import { colors, radii, spacing, typography } from '@/theme';

export function TaskForm({ task }: { task?: Task }) {
  const { saveTask, removeTask, changeStatus } = useTasks();
  const [title, setTitle] = useState(task?.title ?? '');
  const [description, setDescription] = useState(task?.description ?? '');
  const [category, setCategory] = useState<TaskInput['category']>(task?.category ?? null);
  const [priority, setPriority] = useState(task?.priority ?? 'none');
  const [status, setStatus] = useState(task?.status ?? 'active');
  const [dueAt, setDueAt] = useState(task?.dueAt ? new Date(task.dueAt) : null);
  const [showPicker, setShowPicker] = useState(false);
  const [pickerMode, setPickerMode] = useState<'date' | 'time'>('date');
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try { await saveTask({ title, description, category, priority, status, dueAt: dueAt?.toISOString() ?? null }, task?.id); router.back(); }
    catch (error) { Alert.alert('Task not saved', error instanceof Error ? error.message : 'Please try again. Your existing data is unchanged.'); }
    finally { setSaving(false); }
  }
  function changeDate(event: DateTimePickerEvent, date?: Date) {
    if (Platform.OS === 'android') setShowPicker(false);
    if (!date || (event.type !== 'set' && Platform.OS === 'android')) return;
    setDueAt(date);
    if (Platform.OS === 'android' && pickerMode === 'date') { setPickerMode('time'); setShowPicker(true); }
  }
  function deleteCurrent() {
    if (!task) return;
    Alert.alert('Delete task?', `“${task.title}” will no longer appear in your task lists. This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void removeTask(task.id).then(() => router.back()).catch(() => Alert.alert('Task not deleted', 'Please try again.')) },
    ]);
  }
  return <SafeAreaView style={styles.safeArea}><KeyboardAvoidingView style={styles.safeArea} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={styles.header}><Pressable accessibilityRole="button" accessibilityLabel="Close task form" onPress={() => router.back()} hitSlop={12}><Text style={styles.cancel}>Cancel</Text></Pressable><Text style={typography.heading}>{task ? 'Edit task' : 'New task'}</Text><View style={styles.headerSpacer} /></View>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <Text style={styles.label}>TITLE</Text><TextInput value={title} onChangeText={setTitle} placeholder="What needs to be done?" placeholderTextColor={colors.textTertiary} style={styles.input} maxLength={200} autoFocus={!task} />
      <Text style={styles.label}>DESCRIPTION <Text style={styles.optional}>OPTIONAL</Text></Text><TextInput value={description} onChangeText={setDescription} placeholder="Add helpful details…" placeholderTextColor={colors.textTertiary} style={[styles.input, styles.multiline]} multiline textAlignVertical="top" maxLength={4000} />
      <Text style={styles.label}>CATEGORY</Text><View style={styles.choices}><Choice label="None" selected={category === null} onPress={() => setCategory(null)} />{categories.map((value) => <Choice key={value} label={value} selected={category === value} onPress={() => setCategory(value)} />)}</View>
      <Text style={styles.label}>PRIORITY</Text><View style={styles.choices}>{priorities.map((value) => <Choice key={value} label={value === 'none' ? 'None' : value.charAt(0).toUpperCase() + value.slice(1)} selected={priority === value} onPress={() => setPriority(value)} />)}</View>

      <Text style={styles.label}>STATUS</Text><View style={styles.choices}>{(['active', 'waiting', 'completed'] as const).map((value) => <Choice key={value} label={value.charAt(0).toUpperCase() + value.slice(1)} selected={status === value} onPress={() => setStatus(value)} />)}</View>
      <Text style={styles.label}>DUE DATE & TIME <Text style={styles.optional}>OPTIONAL</Text></Text><View style={styles.dateRow}><Button label={dueAt ? `Due ${dueAt.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'Choose due date'} onPress={() => { setPickerMode('date'); setShowPicker((value) => !value); }} variant="secondary" style={styles.dateButton} />{dueAt ? <Button label="Clear" onPress={() => { setDueAt(null); setShowPicker(false); }} variant="secondary" /> : null}</View>
      {showPicker ? <View style={styles.picker}><DateTimePicker value={dueAt ?? new Date()} mode={pickerMode} display={Platform.OS === 'ios' ? 'spinner' : 'default'} onChange={changeDate} /><Button label="Done" variant="secondary" onPress={() => setShowPicker(false)} /></View> : null}
      <Button label={saving ? 'Saving…' : task ? 'Save changes' : 'Create task'} onPress={() => void save()} disabled={saving} style={styles.save} />
      {task ? <><Button label={task.status === 'completed' ? 'Reopen task' : 'Mark complete'} variant="secondary" onPress={() => void changeStatus(task.id, task.status === 'completed' ? 'active' : 'completed').then(() => router.back())} /><Button label="Delete task" variant="danger" onPress={deleteCurrent} /></> : null}
    </ScrollView></KeyboardAvoidingView></SafeAreaView>;
}
function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ selected }} onPress={onPress} style={[styles.choice, selected && styles.choiceSelected]}><Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{label}</Text></Pressable>;
}
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.lg },
  headerSpacer: { width: 52 }, cancel: { ...typography.body, color: colors.primary },
  content: { padding: spacing.xl, paddingTop: spacing.sm, gap: spacing.md },
  label: { ...typography.label, marginTop: spacing.md }, optional: { fontSize: 10, color: colors.textTertiary },
  input: { ...typography.body, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, padding: spacing.lg },
  multiline: { minHeight: 110 }, choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radii.pill },
  choiceSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  choiceText: { ...typography.bodySmall, color: colors.text }, choiceTextSelected: { color: colors.primary, fontWeight: '600' },
  dateRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }, dateButton: { flex: 1 },
  picker: { backgroundColor: colors.surface, borderRadius: radii.md, paddingBottom: spacing.md }, save: { marginTop: spacing.xl },
});
