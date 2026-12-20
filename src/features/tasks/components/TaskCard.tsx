import { nextReminderLabel } from '@/features/reminders/reminder-state';
import { useRef, useState } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { Task } from "../task-model";
import { useTasks } from "../TaskContext";
import { formatDueDate, isOverdue } from "../task-utils";
import { Badge, Card } from "@/components/ui";
import { colors, radii, spacing, typography } from "@/theme";

export function TaskCard({
  task,
  today = false,
}: {
  task: Task;
  today?: boolean;
}) {
  const { changeStatus, reminders } = useTasks();
  const reminder = reminders[task.id];
  const recurring = reminder && reminder.recurrence !== "once";
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  async function complete() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      await changeStatus(task.id, completed ? "active" : "completed");
    } catch {
      Alert.alert("Could not update reminder", "Please try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const completed = task.status === "completed";
  const overdue = isOverdue(task);

  return (
    <Card style={styles.card}>
      <Pressable
        accessibilityRole="checkbox"
        disabled={busy}
        accessibilityState={{ checked: completed, disabled: busy }}
        accessibilityLabel={
          completed
            ? `Reopen ${task.title}`
            : recurring
              ? `Complete this occurrence of ${task.title}`
              : `Complete ${task.title}`
        }
        testID={completed ? `reopen-${task.title}` : `complete-${task.title}`}
        onPress={() => void complete()}
        style={({ pressed }) => [styles.checkbox, pressed && styles.pressed]}
      >
        <View style={[styles.circle, completed && styles.checked]}>
          {completed ? (
            <Ionicons name="checkmark" size={16} color={colors.white} />
          ) : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${task.title}`}
        testID={`task-${task.title}`}
        onPress={() => router.push(`/tasks/${task.id}`)}
        style={({ pressed }) => [styles.content, pressed && styles.pressed]}
      >
        <Text
          style={[
            typography.subheading,
            { fontSize: 15, lineHeight: 20 },
            completed && styles.completed,
          ]}
        >
          {task.title}
        </Text>
        <Text
          testID={`task-due-${task.title}`}
          style={[typography.bodySmall, overdue && styles.overdue]}
        >
          {today && task.dueAt
            ? task.dueHasTime
              ? new Date(task.dueAt).toLocaleTimeString([], {
                  hour: "numeric",
                  minute: "2-digit",
                })
              : "Any time"
            : formatDueDate(task)}
          {recurring
            ? ` · ↻ ${reminder.recurrence === "weekdays" ? "Selected days" : reminder.recurrence}`
            : ""}
          {task.category ? ` · ${task.category}` : ""}
        </Text>
        {!completed &&
        (task.status === "waiting" || task.priority !== "none") ? (
          <View style={styles.badges}>
            <Badge
              label={
                completed
                  ? "COMPLETED"
                  : task.status === "waiting"
                    ? "WAITING"
                    : task.priority === "none"
                      ? "ACTIVE"
                      : task.priority.toUpperCase()
              }
              tone={
                completed || task.status === "waiting"
                  ? "neutral"
                  : overdue || task.priority === "high"
                    ? "orange"
                    : "green"
              }
            />
          </View>
        ) : null}
        {!completed && reminder ? (
          <Text style={typography.caption} accessibilityHint={reminder.notificationRefreshing ? "Previously verified schedule; checking for updates." : undefined}>{nextReminderLabel(reminder)}</Text>
        ) : null}
      </Pressable>
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
  },
  checkbox: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  circle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  checked: { backgroundColor: colors.primary },
  content: { flex: 1, gap: spacing.xs },
  completed: {
    textDecorationLine: "line-through",
    color: colors.textSecondary,
  },
  overdue: { color: colors.accent },
  badges: { marginTop: spacing.xs },
  pressed: { opacity: 0.65 },
});
