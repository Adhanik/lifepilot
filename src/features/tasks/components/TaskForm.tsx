import { notificationOperations } from '@/features/reminders/operation-monitor';
import { useActionScreen } from "@/features/reminders/useActionScreen";
import { useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { DueDateTimeFields } from "./DueDateTimeFields";
import { ReminderFields } from "@/features/reminders/components/ReminderFields";
import { ReminderCard } from "@/features/reminders/components/ReminderCard";
import { ReminderInput } from "@/features/reminders/reminder-model";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { categories, priorities, Task, TaskInput } from "../task-model";
import { useSQLiteContext } from "expo-sqlite";
import { useTasks } from "../TaskContext";
import { Button } from "@/components/ui";
import {
  duplicateRequiringConfirmation,
  TaskDuplicate,
} from "@/features/assistant/duplicate-detection";
import { editingDueAt } from "../task-utils";
import { listTasks } from "../task-repository";
import { colors, radii, spacing, typography } from "@/theme";

export function TaskForm({
  task,
  draft,
}: {
  task?: Task;
  draft?: {
    task: TaskInput;
    reminder: ReminderInput | null;
    proposalId?: string;
  };
}) {
  const { saveTask, removeTask, changeStatus, reminders } = useTasks();
  const db = useSQLiteContext();
  const newTaskId=useRef(`form-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const submissionPending=useRef(false);
  const originalFields = useRef(task).current;
  const [title, setTitle] = useState(task?.title ?? draft?.task.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [category, setCategory] = useState<TaskInput["category"]>(
    task?.category ?? null,
  );
  const [priority, setPriority] = useState(task?.priority ?? "none");
  const [status, setStatus] = useState(task?.status ?? "active");
  const [dueAt, setDueAt] = useState(() => {
    const value = task
      ? editingDueAt(task, reminders[task.id])
      : (draft?.task.dueAt ?? null);
    return value ? new Date(value) : null;
  });
  const [dueHasTime, setDueHasTime] = useState(
    task?.dueHasTime ?? draft?.task.dueHasTime ?? false,
  );
  const persistedDueAt = task
    ? editingDueAt(task, reminders[task.id])
    : (draft?.task.dueAt ?? null);
  const [savedDue, setSavedDue] = useState({
    dueAt: persistedDueAt,
    dueHasTime,
  });
  const [savedReminder, setSavedReminder] = useState<
    ReminderInput | null | undefined
  >(
    task
      ? reminders[task.id]
        ? {
            offset: reminders[task.id].offset,
            customAt: reminders[task.id].customAt,
            recurrence: reminders[task.id].recurrence,
            weekdays: reminders[task.id].weekdays,
            followupMode: reminders[task.id].followupMode ?? null,
            followupIntervalMinutes:
              reminders[task.id].followupIntervalMinutes ?? null,
          }
        : null
      : undefined,
  );
  const [advanced, setAdvanced] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reminder, setReminder] = useState<ReminderInput | null | undefined>(
    draft?.reminder ?? savedReminder,
  );
  const hasPersistedReminder = !!task && !!reminders[task.id];
  const remindersChanged =
    !!task &&
    (hasPersistedReminder || reminder !== undefined) &&
    (dueAt?.toISOString() !== savedDue.dueAt ||
      dueHasTime !== savedDue.dueHasTime ||
      JSON.stringify(reminder ?? savedReminder) !==
        JSON.stringify(savedReminder));
  useActionScreen({ path: task ? `/tasks/${task.id}` : "/tasks/new", taskId: task?.id,
    dirty: !task || saving || remindersChanged || (dueAt?.toISOString() ?? null) !== savedDue.dueAt || dueHasTime !== savedDue.dueHasTime || title !== originalFields?.title || description !== (originalFields?.description ?? "") || category !== originalFields?.category || priority !== originalFields?.priority || status !== originalFields?.status });
  const reminderActionsDisabled = remindersChanged;
  async function save() {
    await persist(false);
  }
  function warnDuplicate(duplicate: TaskDuplicate, input: TaskInput) {
    const date = duplicate.task.dueAt
      ? new Date(duplicate.task.dueAt).toLocaleString()
      : "no deadline";
    Alert.alert(
      duplicate.kind === "strong"
        ? "This task may already exist"
        : "A similar task exists on this date",
      `Existing: “${duplicate.task.title}” — ${date}.`,
      [
        {
          text: "Review / update existing",
          onPress: () => router.replace(`/tasks/${duplicate.task.id}`),
        },
        {
          text: "Create separate task anyway",
          onPress: () => void persist(true, input),
        },
        { text: "Cancel", style: "cancel" },
      ],
    );
  }
  async function persist(allowDuplicate: boolean, confirmedInput?: TaskInput) {
    if(submissionPending.current)return;
    submissionPending.current=true;
    setSaving(true);
    try {
    const input: TaskInput = confirmedInput ?? {
      title,
      description,
      category,
      priority,
      status,
      dueAt: dueAt?.toISOString() ?? null,
      dueHasTime,
    };
    if (!task) {
      const duplicate = duplicateRequiringConfirmation(
        await listTasks(db),
        input,
        allowDuplicate,
      );
      if (duplicate && !allowDuplicate) {
        warnDuplicate(duplicate, input);
        setSaving(false);submissionPending.current=false;
        return;
      }
    }
    if (draft?.proposalId) {
      await db.runAsync(
        "UPDATE messages SET proposal_json = ?, content = ? WHERE proposal_id = ?",
        JSON.stringify({
          type: "create_task",
          task: input,
          reminder: reminder ?? null,
        }),
        `Task: ${input.title}\nDue: ${input.dueAt ? new Date(input.dueAt).toLocaleString() : "No due date"}\nReminder: ${reminder ? "At due time" : "No reminder"}`,
        draft.proposalId,
      );
      router.back();
      setSaving(false);submissionPending.current=false;
      return;
    }
      const outcome=await saveTask(input, task?.id, reminder,task?undefined:newTaskId.current,{backgroundScheduling:!task});
      if(outcome.operationId)await notificationOperations.run(`${outcome.operationId}.form.closeRequested`,async()=>{router.back();});
      else router.back();
    } catch (error) {
      Alert.alert(
        "Task not saved",
        error instanceof Error
          ? error.message
          : "Please try again. Your existing data is unchanged.",
      );
    } finally {
      submissionPending.current=false;
      setSaving(false);
    }
  }
  function deleteCurrent() {
    if (!task) return;
    Alert.alert(
      reminders[task!.id]?.recurrence &&
        reminders[task!.id]?.recurrence !== "once"
        ? "Delete recurring series?"
        : "Delete task?",
      `“${task.title}” will no longer appear in your task lists. This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () =>
            void removeTask(task.id)
              .then(() => router.back())
              .catch(() =>
                Alert.alert("Task not deleted", "Please try again."),
              ),
        },
      ],
    );
  }
  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.safeArea}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close task form"
            testID="close-task-form"
            onPress={() => router.back()}
            hitSlop={12}
          >
            <Text style={styles.cancel}>Cancel</Text>
          </Pressable>
          <Text style={[typography.heading, { flex: 1, textAlign: "center" }]}>
            {task ? "Task details" : "New task"}
          </Text>
          <View style={styles.headerSpacer} />
        </View>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          keyboardDismissMode="on-drag"
        >
          <Text style={styles.label}>TITLE</Text>
          <TextInput
            testID="edit-title"
            value={title}
            onChangeText={setTitle}
            placeholder="What needs to be done?"
            placeholderTextColor={colors.textTertiary}
            style={styles.input}
            maxLength={200}
            autoFocus={!task}
          />
          <Button
            label={advanced ? "Hide details" : "More details & priority"}
            variant="secondary"
            onPress={() => setAdvanced(!advanced)}
          />
          {advanced ? (
            <>
              <Text style={styles.label}>
                DESCRIPTION <Text style={styles.optional}>OPTIONAL</Text>
              </Text>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Add helpful details…"
                placeholderTextColor={colors.textTertiary}
                style={[styles.input, styles.multiline]}
                multiline
                textAlignVertical="top"
                maxLength={4000}
              />
              <Text style={styles.label}>CATEGORY</Text>
              <View style={styles.choices}>
                <Choice
                  label="None"
                  selected={category === null}
                  onPress={() => setCategory(null)}
                />
                {categories.map((value) => (
                  <Choice
                    key={value}
                    label={value}
                    selected={category === value}
                    onPress={() => setCategory(value)}
                  />
                ))}
              </View>
              <Text style={styles.label}>PRIORITY</Text>
              <View style={styles.choices}>
                {priorities.map((value) => (
                  <Choice
                    key={value}
                    label={
                      value === "none"
                        ? "None"
                        : value.charAt(0).toUpperCase() + value.slice(1)
                    }
                    selected={priority === value}
                    onPress={() => setPriority(value)}
                  />
                ))}
              </View>

              <Text style={styles.label}>STATUS</Text>
              <View style={styles.choices}>
                {(["active", "waiting", "completed"] as const).map((value) => (
                  <Choice
                    key={value}
                    label={value.charAt(0).toUpperCase() + value.slice(1)}
                    selected={status === value}
                    onPress={() => setStatus(value)}
                  />
                ))}
              </View>
            </>
          ) : null}
          <DueDateTimeFields
            dueAt={dueAt}
            dueHasTime={dueHasTime}
            onChange={(date, hasTime) => {
              setDueAt(date);
              setDueHasTime(hasTime);
            }}
          />
          {task ? (
            <ReminderCard
              task={task}
              disableActions={reminderActionsDisabled}
            />
          ) : null}
          <ReminderFields
            reminder={reminders[task?.id ?? ""]}
            hasDueTime={!!dueAt && dueHasTime}
            onChange={setReminder}
          />
          <Button
            testID="edit-save"
            label={saving ? "Saving…" : task ? "Save changes" : "Create task"}
            onPress={() => void save()}
            disabled={saving}
            style={styles.save}
          />
          {task ? (
            <>
              <Button
                label={
                  task.status === "completed"
                    ? "Reopen task"
                    : reminders[task.id]?.recurrence &&
                        reminders[task.id]?.recurrence !== "once"
                      ? "Complete this occurrence"
                      : "Mark complete"
                }
                variant="secondary"
                onPress={() =>
                  void changeStatus(
                    task.id,
                    task.status === "completed" ? "active" : "completed",
                  ).then(() => router.back())
                }
              />
              <Button
                testID="edit-delete"
                label={
                  task &&
                  reminders[task.id]?.recurrence !== "once" &&
                  reminders[task.id]
                    ? "Delete recurring series"
                    : "Delete task"
                }
                variant="danger"
                onPress={deleteCurrent}
              />
            </>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceSelected]}
    >
      <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: spacing.lg,
  },
  headerSpacer: { width: 52 },
  cancel: { ...typography.body, color: colors.primary },
  content: {
    padding: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: 80,
    gap: spacing.md,
  },
  label: { ...typography.label, marginTop: spacing.md },
  optional: { fontSize: 10, color: colors.textTertiary },
  input: {
    ...typography.body,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  multiline: { minHeight: 110 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  choice: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.pill,
  },
  choiceSelected: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  choiceText: { ...typography.bodySmall, color: colors.text },
  choiceTextSelected: { color: colors.primary, fontWeight: "600" },
  dateRow: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  dateButton: { flex: 1 },
  picker: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    paddingBottom: spacing.md,
  },
  save: { marginTop: spacing.xl },
});
