import { useRef, useState } from "react";
import { router } from "expo-router";
import {
  Alert,
  Keyboard,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSQLiteContext } from "expo-sqlite";
import { Screen, Card, Button, EmptyState } from "@/components/ui";
import { useTasks } from "@/features/tasks/TaskContext";
import { quickReminderInput } from "@/features/tasks/quick-reminder";
import { listTasks } from "@/features/tasks/task-repository";
import { duplicateRequiringConfirmation } from "@/features/assistant/duplicate-detection";
import { colors, typography } from "@/theme";
export default function InboxScreen() {
  const { tasks, error, saveTask } = useTasks();
  const db = useSQLiteContext();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const gate = useRef(false);
  const items = tasks.filter((t) => !t.dueAt && t.status !== "completed");
  async function capture(value = text, allowDuplicate = false) {
    if (gate.current || !value.trim()) return;
    gate.current = true;
    setBusy(true);
    setFeedback("");
    try {
      const input = quickReminderInput(value, null, false, false, "once", true);
      const duplicate =
        !allowDuplicate &&
        duplicateRequiringConfirmation(await listTasks(db), input.task, false);
      if (duplicate) {
        Alert.alert("A similar task exists", duplicate.task.title, [
          { text: "Cancel", style: "cancel" },
          {
            text: "Review existing",
            onPress: () => router.push(`/tasks/${duplicate.task.id}`),
          },
          {
            text: "Create separately",
            onPress: () => void capture(value, true),
          },
        ]);
        return;
      }
      await saveTask(
        input.task,
        undefined,
        null,
        `capture-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      );
      setText("");
      setFeedback("Saved to Inbox");
      Keyboard.dismiss();
    } catch (e) {
      setFeedback(
        e instanceof Error ? e.message : "Could not save. Try again.",
      );
    } finally {
      gate.current = false;
      setBusy(false);
    }
  }
  return (
    <Screen title="Inbox" description="Capture now. Find a time later.">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          backgroundColor: colors.surface,
          borderRadius: 12,
          padding: 6,
        }}
      >
        <TextInput
          testID="inbox-input"
          accessibilityLabel="Capture a thought"
          placeholder="Something to remember…"
          placeholderTextColor={colors.textTertiary}
          value={text}
          onChangeText={setText}
          editable={!busy}
          maxLength={200}
          returnKeyType="done"
          onSubmitEditing={() => void capture()}
          style={{ ...typography.body, flex: 1, padding: 8, minHeight: 44 }}
        />
        <Pressable
          testID="inbox-capture"
          accessibilityRole="button"
          accessibilityLabel="Save to Inbox"
          accessibilityState={{ disabled: busy || !text.trim() }}
          disabled={busy || !text.trim()}
          onPress={() => void capture()}
          style={{
            width: 44,
            height: 44,
            borderRadius: 12,
            backgroundColor: colors.primarySoft,
            alignItems: "center",
            justifyContent: "center",
            opacity: busy || !text.trim() ? 0.5 : 1,
          }}
        >
          <Ionicons name="add" size={23} color={colors.text} />
        </Pressable>
      </View>
      {feedback ? (
        <Text
          accessibilityLiveRegion="polite"
          testID="inbox-feedback"
          style={{ ...typography.caption, marginTop: 8 }}
        >
          {feedback}
        </Text>
      ) : null}
      <View style={{ gap: 8, marginTop: 16 }}>
        {items.map((t) => (
          <Card key={t.id} style={{ padding: 12, gap: 4 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ${t.title}`}
              onPress={() => router.push(`/tasks/${t.id}`)}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={typography.subheading}>{t.title}</Text>
            </Pressable>
            <Button
              label="Schedule reminder"
              testID={`schedule-${t.title}`}
              variant="secondary"
              onPress={() =>
                router.push({
                  pathname: "/tasks/new",
                  params: { taskId: t.id },
                })
              }
            />
          </Card>
        ))}
      </View>
      {!items.length ? (
        <EmptyState
          title="A little space for your thoughts"
          description="Capture something above. Give it a time when you’re ready."
          icon="file-tray-outline"
        />
      ) : null}
      {error ? <Text style={{ color: colors.accent }}>{error}</Text> : null}
    </Screen>
  );
}
