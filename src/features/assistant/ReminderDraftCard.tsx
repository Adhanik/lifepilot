import { FollowupModeExplanation } from "@/features/reminders/components/FollowupModeExplanation";
import { useReducedMotion } from "@/components/ui/useReducedMotion";
import { useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DateTimePicker, {
  DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { Button } from "@/components/ui";
import type { ReminderInput } from "@/features/reminders/reminder-model";
import { colors, radii, spacing, typography } from "@/theme";
import { draftDate, TaskDraft } from "./task-draft";
import type { TaskInput } from "@/features/tasks/task-model";

import {
  combineReminderDateTime,
  reminderDraftValidation,
} from "./draft-validation";
import { applyPickerSelection } from "./picker-selection";
export type DraftValue = { task: TaskInput; reminder: ReminderInput | null };
export function ReminderDraftCard({
  draft,
  busy,
  onConfirm,
  onCancel,
}: {
  draft: TaskDraft;
  busy: boolean;
  onConfirm: (value: DraftValue) => void;
  onCancel: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const [title, setTitle] = useState(draft.title ?? "");
  const [date, setDate] = useState<Date | null>(draftDate(draft));
  const [time, setTime] = useState<Date | null>(
    draft.time.kind === "exact" ? dateFromTime(draft.time) : null,
  );
  const colorScheme = useColorScheme() === "dark" ? "dark" : "light";
  const pickerColors =
    colorScheme === "dark"
      ? { background: "#1C1C1E", text: "#FFFFFF" }
      : { background: colors.surface, text: colors.text };
  const [picker, setPicker] = useState<"date" | "time" | null>(null);
  const [pickerValue, setPickerValue] = useState(new Date());
  const validationError = reminderDraftValidation(
    title,
    combineReminderDateTime(date, time),
    !!date,
    !!time,
    new Date(),
    draft.error,
  );
  function confirm() {
    const dueAt = combineReminderDateTime(date, time);
    if (validationError || busy || !dueAt) return;
    const reminder: ReminderInput = {
      offset: "due",
      customAt: null,
      recurrence: draft.recurrence,
      weekdays: draft.weekdays ?? [],
    };
    onConfirm({
      task: {
        title: title.trim(),
        description: null,
        category: null,
        priority: "none",
        status: "active",
        dueAt: dueAt.toISOString(),
        dueHasTime: true,
      },
      reminder,
    });
  }
  function openPicker(kind: "date" | "time") {
    setPickerValue((kind === "date" ? date : time) ?? new Date());
    setPicker(kind);
  }
  function changePicker(event: DateTimePickerEvent, value?: Date) {
    if (Platform.OS === "android") setPicker(null);
    if (!value || (event.type !== "set" && Platform.OS === "android")) return;
    setPickerValue(value);
    if (Platform.OS === "android") {
      if (picker === "date") setDate(value);
      else setTime(value);
    }
  }
  function closePicker(confirm: boolean) {
    if (picker === "date")
      setDate((previous) =>
        applyPickerSelection(previous, pickerValue, confirm),
      );
    else if (picker === "time")
      setTime((previous) =>
        applyPickerSelection(previous, pickerValue, confirm),
      );
    setPicker(null);
  }
  return (
    <View style={styles.card}>
      {validationError ? (
        <Text accessibilityLiveRegion="polite" style={styles.warning}>
          {validationError}
        </Text>
      ) : null}
      <Text style={styles.label}>TASK</Text>
      <TextInput
        value={title}
        onChangeText={setTitle}
        style={styles.input}
        maxLength={200}
        accessibilityLabel="Reminder task"
      />
      <Pressable
        accessibilityRole="button"
        testID={`reminder-date-${draft.title ?? ""}`}
        accessibilityLabel="Reminder date"
        onPress={() => openPicker("date")}
        style={styles.field}
      >
        <Text style={styles.label}>DATE</Text>
        <Text testID={`reminder-date-value-${draft.title ?? ""}`}>
          {date?.toLocaleDateString(undefined, {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric",
          }) ?? "Choose date"}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        testID={`reminder-time-${draft.title ?? ""}`}
        accessibilityLabel="Reminder time"
        onPress={() => openPicker("time")}
        style={styles.field}
      >
        <Text style={styles.label}>TIME</Text>
        <Text testID={`reminder-time-value-${draft.title ?? ""}`}>
          {time?.toLocaleTimeString(undefined, {
            hour: "numeric",
            minute: "2-digit",
          }) ?? "Choose time"}
        </Text>
      </Pressable>
      <Text style={typography.caption}>
        Notification at task time ·{" "}
        {draft.recurrence === "once"
          ? "One time"
          : `Repeats ${draft.recurrence}`}
      </Text>
      <Modal
        visible={picker !== null}
        transparent
        animationType={reducedMotion ? "none" : "slide"}
        onRequestClose={() => closePicker(false)}
      >
        <SafeAreaView style={styles.modalOverlay} edges={["top", "bottom"]}>
          <Pressable
            style={styles.modalDismiss}
            accessibilityLabel="Dismiss picker"
            onPress={() => closePicker(false)}
          />
          <View
            style={[
              styles.pickerSheet,
              { backgroundColor: pickerColors.background },
            ]}
          >
            <Text style={[typography.subheading, { color: pickerColors.text }]}>
              {picker === "date"
                ? "Choose reminder date"
                : "Choose reminder time"}
            </Text>
            <Text
              accessibilityLiveRegion="polite"
              style={[styles.pickerSelection, { color: pickerColors.text }]}
            >
              {picker ? formatPickerValue(pickerValue, picker) : ""}
            </Text>
            {picker ? (
              <View style={styles.pickerFrame}>
                <DateTimePicker
                  testID="reminder-native-picker"
                  value={pickerValue}
                  mode={picker}
                  display={Platform.OS === "ios" ? "spinner" : "default"}
                  themeVariant={colorScheme}
                  textColor={pickerColors.text}
                  style={styles.nativePicker}
                  onValueChange={(_event, value) =>
                    changePicker(
                      {
                        type: "set",
                        nativeEvent: {
                          timestamp: value.getTime(),
                          utcOffset: -value.getTimezoneOffset(),
                        },
                      },
                      value,
                    )
                  }
                />
              </View>
            ) : null}
            <View style={styles.pickerActions}>
              <Button
                label="Cancel"
                variant="secondary"
                style={styles.pickerButton}
                onPress={() => closePicker(false)}
              />
              <Button
                testID="reminder-picker-done"
                label="Done"
                style={styles.pickerButton}
                onPress={() => closePicker(true)}
              />
            </View>
          </View>
        </SafeAreaView>
      </Modal>
      <FollowupModeExplanation value={null} />
      <Button
        testID={`reminder-create-${draft.title ?? ""}`}
        label="Confirm reminder"
        onPress={confirm}
        disabled={!!validationError || busy}
      />
      <Button
        label="Cancel"
        variant="secondary"
        onPress={onCancel}
        disabled={busy}
      />
    </View>
  );
}
export function formatPickerValue(value: Date, mode: "date" | "time"): string {
  return mode === "date"
    ? value.toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : value.toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      });
}
function dateFromTime(value: TaskDraft["time"]): Date {
  const date = new Date();
  date.setHours(value.hour ?? 0, value.minute ?? 0, 0, 0);
  return date;
}
const styles = StyleSheet.create({
  card: { gap: spacing.sm, minWidth: 260 },
  label: typography.label,
  input: {
    ...typography.body,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing.sm,
  },
  field: { gap: spacing.xs, paddingVertical: spacing.sm },
  warning: { ...typography.bodySmall, color: colors.accent },
  modalOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "#00000055",
  },
  modalDismiss: { flex: 1 },
  pickerSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  pickerSelection: { ...typography.body, textAlign: "center" },
  pickerFrame: { height: 216, width: "100%", alignSelf: "center" },
  nativePicker: { height: 216, width: "100%" },
  pickerActions: { flexDirection: "row", gap: spacing.md },
  pickerButton: { flex: 1 },
});
