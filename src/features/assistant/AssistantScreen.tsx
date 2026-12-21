import { ensureCreationTaskId, prepareSnoozeExecution, releaseMessageClaim } from './conversation-repository';
import { cloudConsentEnabled } from './cloud-consent';
import { readableSchedule } from "@/features/tasks/date-label";
import { useEffect, useRef, useState, useCallback } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSQLiteContext } from "expo-sqlite";
import { useReducedMotion } from "@/components/ui/useReducedMotion";
import { IconButton } from "@/components/ui/IconButton";
import { consumeVoiceTranscript } from "@/features/voice/voice-session";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useTasks } from "@/features/tasks/TaskContext";
import { getTask, listTasks } from "@/features/tasks/task-repository";
import { listOccurrences } from "@/features/reminders/followup-repository";
import { duplicateRequiringConfirmation } from "./duplicate-detection";
import { undoCreatedTask } from "./undo";
import { executeConfirmedAction } from "./action-executor";
import { parseStructuredIntention } from "./intent-parser";
import { intentProposal } from "./intent-model";
import { resolveTaskDraft, TaskDraft } from "./task-draft";
import { DraftValue, ReminderDraftCard } from "./ReminderDraftCard";
import { DraftOperations } from "./draft-operation";
import { handleAssistantMessage } from "./assistant-flow";
import {
  getTaskDraft,
  saveTaskDraft,
  savePendingIntent,
} from "./conversation-repository";
import { requestAssistant } from "./assistant-client";
import { AssistantAction } from "./assistant-schema";
import {
  addMessage,
  clearConversations,
  getConversation,
  Message,
  setMessageStatus,
  claimMessage,
  saveDraftProposal,
  completeMessage,
} from "./conversation-repository";
import { Button, Card } from "@/components/ui";
import { colors, radii, spacing, typography } from "@/theme";
const prompts = [
  "Remind me to pay my electricity bill tomorrow at 3 PM.",
  "What tasks do I have today?",
  "Show my overdue tasks.",
  "What should I focus on today?",
];
export default function AssistantScreen() {
  const reducedMotion = useReducedMotion();
  const followScroll = useRef(true);
  const db = useSQLiteContext();
  const { tasks, reminders, saveTask, changeStatus, removeTask, snooze } =
    useTasks();

  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [retryMessageId, setRetryMessageId] = useState<number | null>(null);
  const [pendingIntent, setPendingIntent] = useState<TaskDraft | null>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardWillShow", () =>
      setKeyboardVisible(true),
    );
    const hide = Keyboard.addListener("keyboardWillHide", () =>
      setKeyboardVisible(false),
    );
    return () => {
      show.remove();
      hide.remove();
      request.current?.abort();
    };
  }, []);
  useEffect(() => {
    void getConversation(db).then(async (c) => {
      setConversationId(c.id);
      setMessages(c.messages);
      setPendingIntent(await getTaskDraft(db, c.id));
    });
  }, [db]);
  useFocusEffect(
    useCallback(() => {
      if (conversationId)
        void getConversation(db, conversationId).then((c) =>
          setMessages(c.messages),
        );
    }, [db, conversationId]),
  );
  const sending = useRef(false);
  const { voiceSession } = useLocalSearchParams<{ voiceSession?: string }>();
  useEffect(() => {
    if (!voiceSession || !conversationId) return;
    const text = consumeVoiceTranscript(voiceSession);
    if (text) void send(text);
  }, [voiceSession, conversationId]);
  async function send(text = input, isRetry = false) {
    if (!text.trim() || sending.current || loading || !conversationId) return;
    sending.current = true;
    followScroll.current = true;
    try {
      setError("");
      const occurrences =
        /\b(?:complete|completed|finish|finished|done)\b/i.test(text)
          ? await listOccurrences(db)
          : [];
      const resolution = handleAssistantMessage(
        text,
        pendingIntent,
        tasks,
        reminders,
        new Date(),
        occurrences,
      );
      if (resolution) {
        if (!isRetry)
          await addMessage(db, conversationId, {
            role: "user",
            content: text.trim(),
            status: "complete",
          });
        if (resolution.draft && resolution.response.type === "clarification") {
          const messageId = await addMessage(db, conversationId, {
            role: "assistant",
            content: resolution.response.message,
            draft: resolution.draft,
            status: "pending",
          });
          const proposalId = `p-${Date.now()}-${messageId}`;
          await db.runAsync(
            "UPDATE messages SET proposal_id = ?, task_id = ? WHERE id = ?",
            proposalId,
            `task-${messageId}`,
            messageId,
          );
          await saveTaskDraft(db, conversationId, resolution.draft);
          setPendingIntent(resolution.draft);
          setMessages((await getConversation(db, conversationId)).messages);
          setInput("");
          return;
        }
        const action =
          resolution.response.type === "proposal"
            ? resolution.response.action
            : undefined;
        const automatic =
          action?.type === "create_task" &&
          !!action.task.dueAt &&
          !!action.reminder &&
          resolution.draft === null;
        const messageId = await addMessage(db, conversationId, {
          role: "assistant",
          content: resolution.response.message,
          status: action && !automatic ? "pending" : "complete",
          expectedRevision: action ? tasks.find(task=>task.id===(action.type === "create_task" ? action.linkedTaskId : action.taskId))?.revision : undefined,
          action,
        });
        if (action)
          await db.runAsync(
            "UPDATE messages SET proposal_id = ?, task_id = ? WHERE id = ?",
            `p-${Date.now()}-${messageId}`,
            action.type === "create_task" ? `task-${messageId}` : null,
            messageId,
          );
        await saveTaskDraft(db, conversationId, resolution.draft);
        setPendingIntent(resolution.draft);
        setMessages((await getConversation(db, conversationId)).messages);
        setInput("");
        if (automatic) {
          const message = (
            await getConversation(db, conversationId)
          ).messages.find((item) => item.id === messageId);
          if (message) await persistConfirmed(message);
        }
        return;
      }
      setLoading(true);
      setInput("");
      const controller = new AbortController();
      request.current = controller;
      try {
        const userMessageId = isRetry
          ? (await getConversation(db, conversationId)).messages.filter(item => item.role === "user").at(-1)?.id
          : await addMessage(db, conversationId, { role: "user", content: text.trim(), status: "complete" });
        if (!userMessageId) throw new Error("This request cannot be retried. Please send a new message.");
        const response = await requestAssistant(
          text.trim(),
          tasks,
          reminders,
          messages,
          controller.signal,
          () => cloudConsentEnabled(db),
          `cloud-${conversationId}-${userMessageId}`,
        );
        const action =
          response.type === "proposal" ? response.action : undefined;
        await addMessage(db, conversationId, {
          role: "assistant",
          content: response.message,
          status: action ? "pending" : "complete",
          expectedRevision: action && action.type !== "create_task" ? tasks.find(task=>task.id===action.taskId)?.revision : undefined,
          action,
        });
        setMessages((await getConversation(db, conversationId)).messages);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "The assistant is unavailable. Please retry.",
        );
      } finally {
        setLoading(false);
        request.current = null;
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not process your message.",
      );
    } finally {
      sending.current = false;
    }
  }
  async function confirm(message: Message) {
    const action = message.action;
    if (!action || message.status !== "pending") return;
    if (
      action.type !== "create_task" &&
      !tasks.some((task) => task.id === action.taskId)
    ) {
      Alert.alert(
        "Task not found",
        "This task changed since the proposal. No changes were made.",
      );
      return;
    }
    await persistConfirmed(message);
  }
  const [operations, setOperations] = useState<ReadonlySet<number>>(new Set());
  const operationGuard = useRef(new DraftOperations());
  const undoing = useRef(new Set<number>());
  async function persistConfirmed(
    message: Message,
    allowDuplicate = false,
    saveDraft = false,
  ) {
    const action = message.action;
    if (!action || !operationGuard.current.claim(message.id)) return;
    setOperations((current) => new Set(current).add(message.id));
    setRetryMessageId(null);
    let claimed=false;
    try {
      if(action.type === "create_task" && !message.taskId)message={...message,taskId:await ensureCreationTaskId(db,message.id)};
      if (saveDraft && message.taskId)
        await saveDraftProposal(db, message.id, action, message.taskId);
      if (
        action.type === "create_task" &&
        !action.linkedTaskId &&
        !(await getTask(db, message.taskId ?? ""))
      ) {
        const duplicate = duplicateRequiringConfirmation(
          await listTasks(db),
          action.task,
          allowDuplicate,
        );
        if (duplicate && !allowDuplicate) {
          await db.runAsync(
            `UPDATE messages SET status = 'pending' WHERE id = ? AND status = 'complete'`,
            message.id,
          );
          setMessages((await getConversation(db, conversationId)).messages);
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
                text: "Cancel new request",
                style: "cancel",
                onPress: () => {
                  void setMessageStatus(db, message.id, "cancelled")
                    .then(() => getConversation(db, conversationId))
                    .then((next) => setMessages(next.messages));
                },
              },
              {
                text: "Review / update existing",
                onPress: () => router.push(`/tasks/${duplicate.task.id}`),
              },
              {
                text: "Create separate task anyway",
                onPress: () => void persistConfirmed(message, true),
              },
              {
                text: "Cancel",
                style: "cancel",
                onPress: () => {
                  void setMessageStatus(db, message.id, "cancelled")
                    .then(() => getConversation(db, conversationId))
                    .then((next) => setMessages(next.messages));
                },
              },
            ],
          );
          return;
        }
      }
      await saveTaskDraft(db, conversationId, null);
      setPendingIntent(null);
      const outcome = await executeConfirmedAction(action, {
        tasks: await listTasks(db),
        createdTaskId: message.taskId,
        expectedRevision: message.expectedRevision,
        requireRevision: true,
        saveTask,
        changeStatus,
        removeTask,
        snooze: async (id,option)=>{
          const target=await prepareSnoozeExecution(db,message.id,id,option);
          await snooze(id,option,target.occurrenceKey,message.expectedRevision,target.until);
        },
        claim: async () => {claimed=await claimMessage(db,message.id);return claimed;},
      });
      if (!outcome.executed) return;
      const savedTaskId =
        outcome.taskId ??
        (action.type === "create_task" ? message.taskId : action.taskId);
      if (savedTaskId) await completeMessage(db, message.id, savedTaskId);
      setMessages((await getConversation(db, conversationId)).messages);
    } catch (failure) {
      if (
        action.type === "create_task" &&
        message.taskId &&
        (await getTask(db, message.taskId))
      ) {
        await completeMessage(db, message.id, message.taskId);
      } else {
        await db.runAsync(
          `UPDATE messages SET status = 'pending' WHERE id = ? AND status IN ('pending', 'complete')`,
          message.id,
        );
      }
      setError(
        failure instanceof Error
          ? failure.message
          : "The action could not be saved. Try again.",
      );
      setRetryMessageId(message.id);
      setMessages((await getConversation(db, conversationId)).messages);
    } finally {
      if(claimed)await releaseMessageClaim(db,message.id).catch(()=>undefined);
      operationGuard.current.release(message.id);
      setOperations((current) => {
        const next = new Set(current);
        next.delete(message.id);
        return next;
      });
    }
  }
  async function undoCreated(message: Message) {
    if (!message.taskId || undoing.current.has(message.id)) return;
    undoing.current.add(message.id);
    try {
      await undoCreatedTask(db, message.taskId, removeTask);
      await db.runAsync(
        `UPDATE messages SET status = 'cancelled', undone = 1 WHERE id = ?`,
        message.id,
      );
      setMessages((await getConversation(db, conversationId)).messages);
    } catch {
      setError(
        "Undo could not be completed. The saved task is still available to review.",
      );
    } finally {
      undoing.current.delete(message.id);
    }
  }
  function edit(message: Message) {
    const action = message.action;
    if (!action) return;
    if (message.taskId && message.status === "executed") {
      router.push(`/tasks/${message.taskId}`);
      return;
    }
    if (action.type === "create_task")
      router.push({
        pathname: "/tasks/new",
        params: {
          task: JSON.stringify(action.task),
          reminder: action.reminder ? JSON.stringify(action.reminder) : "",
          proposalId: message.proposalId ?? String(message.id),
        },
      });
    else router.push(`/tasks/${action.taskId}`);
  }
  async function confirmDraft(message: Message, value: DraftValue) {
    const updated = {
      ...message,
      action: {
        type: "create_task" as const,
        task: value.task,
        reminder: value.reminder,
      },
      taskId: message.taskId ?? `task-${message.id}`,
    };
    await persistConfirmed(updated, false, true);
  }
  async function cancelDraft(message: Message) {
    await db.runAsync(
      "UPDATE messages SET status = 'cancelled', draft_json = NULL WHERE id = ? AND status = 'pending'",
      message.id,
    );
    await saveTaskDraft(db, conversationId, null);
    setPendingIntent(null);
    setMessages((await getConversation(db, conversationId)).messages);
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top"]}>
      <KeyboardAvoidingView
        style={styles.safeArea}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={typography.title}>Assistant</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Start new conversation"
            onPress={() =>
              Alert.alert(
                "Start a new conversation?",
                "This clears the locally stored conversation from this device.",
                [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "New conversation",
                    onPress: () =>
                      void clearConversations(db)
                        .then(() => getConversation(db))
                        .then((next) => {
                          setConversationId(next.id);
                          setMessages([]);
                          setPendingIntent(null);
                        }),
                  },
                ],
              )
            }
          >
            <Ionicons name="create-outline" size={25} color={colors.primary} />
          </Pressable>
        </View>
        {pendingIntent &&
        !messages.some(
          (message) => message.status === "pending" && message.draft,
        ) ? (
          <Card style={styles.pending}>
            <Text style={typography.bodySmall}>
              Incomplete reminder: {pendingIntent.title ?? "Choose a task"}
            </Text>
          </Card>
        ) : null}
        <ScrollView
          ref={scroll}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          scrollEventThrottle={100}
          onScroll={({ nativeEvent: e }) => {
            followScroll.current =
              e.contentSize.height -
                e.layoutMeasurement.height -
                e.contentOffset.y <
              100;
          }}
          onContentSizeChange={() => {
            if (followScroll.current)
              scroll.current?.scrollToEnd({ animated: !reducedMotion });
          }}
        >
          {!messages.length ? (
            <>
              <Card muted style={styles.intro}>
                <Ionicons name="sparkles" size={26} color={colors.primary} />
                <Text style={typography.subheading}>How can I help?</Text>
                <Text style={typography.bodySmall}>
                  Ask about your day or describe a reminder. Changes to existing
                  tasks ask for confirmation.
                </Text>
              </Card>
              {prompts.map((prompt) => (
                <Pressable
                  key={prompt}
                  onPress={() => setInput(prompt)}
                  style={styles.prompt}
                >
                  <Text style={styles.promptText}>{prompt}</Text>
                </Pressable>
              ))}
            </>
          ) : null}
          {messages.map((message) => (
            <View
              key={message.id}
              style={[
                styles.bubble,
                message.role === "user" ? styles.user : styles.assistant,
              ]}
            >
              {message.status !== "executed" &&
              !(message.draft && message.status === "pending") ? (
                <Text
                  style={[
                    styles.messageText,
                    message.role === "user" && styles.userText,
                  ]}
                >
                  {message.content}
                </Text>
              ) : null}
              {message.draft && message.status === "pending" ? (
                <ReminderDraftCard
                  draft={message.draft}
                  busy={operations.has(message.id)}
                  onConfirm={(value) => void confirmDraft(message, value)}
                  onCancel={() => void cancelDraft(message)}
                />
              ) : null}
              {message.action &&
              !message.draft &&
              message.status === "pending" ? (
                <View style={styles.actions}>
                  <PendingActionSummary
                    message={message}
                    tasks={tasks}
                    reminders={reminders}
                  />
                  <Button
                    label="Confirm"
                    onPress={() => void confirm(message)}
                  />
                  <View
                    style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
                  >
                    <Button
                      label="Edit"
                      variant="secondary"
                      style={{ flexGrow: 1 }}
                      onPress={() => edit(message)}
                    />
                    <Button
                      label="Cancel"
                      variant="secondary"
                      style={{ flexGrow: 1 }}
                      onPress={() => {
                        void setMessageStatus(db, message.id, "cancelled")
                          .then(() =>
                            savePendingIntent(db, conversationId, null),
                          )
                          .then(() => getConversation(db, conversationId))
                          .then((next) => {
                            setPendingIntent(null);
                            setMessages(next.messages);
                          });
                      }}
                    />
                  </View>
                </View>
              ) : null}
              {message.status === "executed" ? (
                <SavedActionCard
                  message={message}
                  tasks={tasks}
                  reminders={reminders}
                  onEdit={() => router.push(`/tasks/${message.taskId}`)}
                  onOpen={() => router.push(`/tasks/${message.taskId}`)}
                  onUndo={() => void undoCreated(message)}
                  undoing={undoing.current.has(message.id)}
                />
              ) : null}
              {message.status === "cancelled" ? (
                <Text style={styles.status}>
                  {message.undone
                    ? "Creation undone"
                    : "Cancelled — no changes made"}
                </Text>
              ) : null}
            </View>
          ))}
          {loading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.primary} />
              <Text style={typography.bodySmall}>Thinking carefully…</Text>
            </View>
          ) : null}
          {error ? (
            <Card style={styles.error}>
              <Text style={styles.errorText}>{error}</Text>
              <Button
                label="Retry"
                variant="secondary"
                onPress={() => {
                  const message = messages.find(
                    (item) => item.id === retryMessageId,
                  );
                  if (message) void persistConfirmed(message);
                  else
                    void send(
                      messages.filter((item) => item.role === "user").at(-1)
                        ?.content ?? "",
                      true,
                    );
                }}
              />
            </Card>
          ) : null}
        </ScrollView>
        <View style={styles.composerTools}>
          {keyboardVisible ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss keyboard"
              onPress={() => Keyboard.dismiss()}
              style={styles.dismiss}
            >
              <Ionicons name="chevron-down" size={18} color={colors.primary} />
              <Text style={styles.dismissText}>Dismiss keyboard</Text>
            </Pressable>
          ) : null}
          {loading ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel AI request"
              onPress={() => request.current?.abort()}
            >
              <Text style={styles.dismissText}>Cancel request</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={styles.inputRow}>
          <IconButton
            accent
            icon="mic-outline"
            label="Speak to LifePilot"
            testID="assistant-voice"
            onPress={() => router.navigate("/voice")}
          />
          <TextInput
            testID="assistant-input"
            value={input}
            onChangeText={setInput}
            placeholder="Ask LifePilot…"
            placeholderTextColor={colors.textTertiary}
            multiline
            style={styles.input}
            maxLength={4000}
          />
          <Pressable
            accessibilityRole="button"
            testID="assistant-send"
            accessibilityLabel="Send message"
            disabled={!input.trim() || loading}
            onPress={() => void send()}
            style={[styles.send, (!input.trim() || loading) && styles.disabled]}
          >
            <Ionicons name="arrow-up" size={22} color={colors.white} />
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Assistant privacy and connection information"
          onPress={() =>
            Alert.alert(
              "Assistant & privacy",
              "Supported reminder commands run on your device. Cloud AI is optional and off by default. Enable or revoke sharing of messages and relevant task titles, statuses and dates with RouterHub and its AI provider in Settings. Audio is never uploaded.",
            )
          }
        >
          <Text style={styles.privacy}>Privacy & connection</Text>
        </Pressable>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
function PendingActionSummary({
  message,
  tasks,
  reminders,
}: {
  message: Message;
  tasks: import("@/features/tasks/task-model").Task[];
  reminders: Record<
    string,
    import("@/features/reminders/reminder-model").Reminder
  >;
}) {
  const action = message.action;
  if (!action) return null;
  const task =
    action.type === "create_task" || action.type === "update_task"
      ? action.task
      : tasks.find((t) => t.id === action.taskId);
  if (!task) return null;
  const reminder =
    action.type === "create_task" || action.type === "update_task"
      ? action.reminder
      : reminders[action.taskId];
  const when =
    action.type === "set_status" && action.occurrenceKey
      ? action.occurrenceKey
      : task.dueAt;
  return (
    <View
      testID="assistant-confirmation"
      style={{
        borderLeftWidth: 3,
        borderColor: colors.primarySoft,
        paddingLeft: 10,
        gap: 4,
      }}
    >
      <Text style={typography.subheading}>{task.title}</Text>
      <Text style={typography.bodySmall}>
        {when ? readableSchedule(when, task.dueHasTime) : "No schedule"}
      </Text>
      {reminder ? (
        <Text style={typography.caption}>
          {reminder.recurrence === "once"
            ? "One-time reminder"
            : `Repeats ${reminder.recurrence}`}
          {action.type === "set_status" && action.occurrenceKey
            ? " · This occurrence only"
            : ""}
        </Text>
      ) : null}
      {action.type === "create_task" || action.type === "update_task" ? (
        <Text style={typography.caption}>
          {reminder
            ? "Notification requested · scheduling checked after confirmation"
            : "Notifications off"}
        </Text>
      ) : null}
    </View>
  );
}
function SavedActionCard({
  message,
  tasks,
  reminders,
  onEdit,
  onOpen,
  onUndo,
  undoing,
}: {
  message: Message;
  tasks: import("@/features/tasks/task-model").Task[];
  reminders: Record<
    string,
    import("@/features/reminders/reminder-model").Reminder
  >;
  onEdit: () => void;
  onOpen: () => void;
  onUndo: () => void;
  undoing: boolean;
}) {
  const task = tasks.find((item) => item.id === message.taskId);
  const reminder = message.taskId ? reminders[message.taskId] : undefined;
  if (!task) return <Text style={styles.status}>Action completed</Text>;
  const created = message.action?.type === "create_task";
  const creationAction =
    message.action?.type === "create_task" ? message.action : undefined;
  const notification =
    reminder?.notificationId && reminder.status === "scheduled"
      ? "Scheduled and verified on this device"
      : creationAction?.reminder
        ? "Not scheduled — open the task to review notification access"
        : "No notification";
  return (
    <View style={styles.actions}>
      <Text style={typography.subheading}>
        {created
          ? "Reminder saved"
          : message.action?.type === "set_status" &&
              message.action.occurrenceKey
            ? "Occurrence completed"
            : "Task updated"}
      </Text>
      <Text>Task: {task.title}</Text>
      {task.dueAt ? (
        <Text>
          When:{" "}
          {readableSchedule(
            message.action?.type === "set_status" &&
              message.action.occurrenceKey
              ? message.action.occurrenceKey
              : task.dueAt,
          )}
        </Text>
      ) : null}
      {creationAction?.reminder ? (
        <Text>Notification: {notification}</Text>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button label="Edit" variant="secondary" onPress={onEdit} />
        <Button label="Open Task" variant="secondary" onPress={onOpen} />
        {created ? (
          <Button
            label="Undo"
            variant="secondary"
            onPress={onUndo}
            disabled={undoing}
          />
        ) : null}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  composerTools: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
  },
  dismiss: { flexDirection: "row", gap: spacing.xs, alignItems: "center" },
  dismissText: {
    ...typography.bodySmall,
    color: colors.primary,
    fontWeight: "600",
  },
  pending: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  safeArea: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.xl,
    paddingBottom: spacing.md,
  },
  messages: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    gap: 10,
    flexGrow: 1,
  },
  intro: { alignItems: "center", gap: spacing.sm, padding: spacing.xl },
  prompt: {
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  promptText: { ...typography.bodySmall, color: colors.primary },
  bubble: {
    borderRadius: radii.md,
    padding: spacing.md,
    maxWidth: "96%",
    gap: spacing.sm,
  },
  user: { alignSelf: "flex-end", backgroundColor: colors.primary },
  assistant: {
    alignSelf: "flex-start",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  messageText: { ...typography.body, fontSize: 15, lineHeight: 22 },
  userText: { color: colors.white },
  actions: { gap: spacing.sm, minWidth: 0 },
  status: { ...typography.caption, color: colors.primary },
  loading: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  error: { gap: spacing.sm },
  errorText: { ...typography.bodySmall, color: colors.accent },
  inputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    ...typography.body,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.4 },
  privacy: {
    ...typography.caption,
    textAlign: "center",
    padding: spacing.sm,
    paddingBottom: spacing.md,
  },
});
