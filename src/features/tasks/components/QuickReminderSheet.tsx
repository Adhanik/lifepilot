import { notificationOperations } from '@/features/reminders/operation-monitor';
import { useActionScreen } from "@/features/reminders/useActionScreen";
import { FollowupModeSelector } from "@/features/reminders/components/FollowupModeSelector";
import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import DateTimePicker from "@react-native-community/datetimepicker";
import { router } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { Button } from "@/components/ui";
import { IconButton } from "@/components/ui/IconButton";
import { useTasks } from "../TaskContext";
import { getTask, listTasks } from "../task-repository";
import { getReminder } from "@/features/reminders/reminder-repository";
import { duplicateRequiringConfirmation } from "@/features/assistant/duplicate-detection";
import { quickReminderInput, SubmissionGate } from "../quick-reminder";
import { colors, typography } from "@/theme";
import type { ReminderInput } from "@/features/reminders/reminder-model";
export function QuickReminderSheet({
  mode,
  taskId,
}: {
  mode?: string;
  taskId?: string;
}) {
  const { tasks, reminders, creationScheduling, saveTask } = useTasks();
  const original = useRef(tasks.find((t) => t.id === taskId)).current;
  const db = useSQLiteContext();
  const [title, setTitle] = useState(original?.title ?? "");
  const [date, setDate] = useState(new Date());
  const originalDate = useRef(date.getTime());
  const [hasTime, setHasTime] = useState(false);
  const [notify, setNotify] = useState(true);
  const [recurrence, setRecurrence] =
    useState<ReminderInput["recurrence"]>("once");
  const [followupMode, setFollowupMode] = useState<ReminderInput["followupMode"]>(null);
  const [more, setMore] = useState(false);
  const [picker, setPicker] = useState<"date" | "time" | null>(null);
  const [draft, setDraft] = useState(new Date());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const [savedWhen, setSavedWhen] = useState<string | null>(null);
  const gate = useRef(new SubmissionGate());
  const newId = useRef(
    `quick-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  useActionScreen({ path: "/tasks/new", dirty: !saved && (!!title.trim() || hasTime || date.getTime() !== originalDate.current || picker !== null || !notify || recurrence !== "once" || followupMode !== null || !!taskId || busy) });
  const savedReminder=reminders[taskId??newId.current];
  const creationStatus=creationScheduling[taskId??newId.current];
  useEffect(()=>{
    if(!saved?.startsWith('Reminder saved'))return;
    if(savedReminder?.notificationVerification==='verified'&&savedReminder.nextNotificationAt||creationStatus==='scheduled')setSaved('Reminder saved · Notification scheduled');
    else if(creationStatus==='failed')setSaved('Reminder saved · Notification scheduling failed. Retry in Settings.');
    else if(creationStatus==='disabled')setSaved('Reminder saved · Notifications are disabled. Check Settings.');
    else if(creationStatus==='unverified')setSaved('Reminder saved · Notification schedule unverified. Check Settings.');
    // A snapshot taken before scheduling starts is not the outcome of this save.
  },[saved,savedReminder,creationStatus]);
  const capture = mode === "capture";
  function shortcut(minutes: number) {
    const d = new Date(Date.now() + minutes * 60000);
    d.setSeconds(0, 0);
    setDate(d);
    setHasTime(true);
    Keyboard.dismiss();
  }
  async function save(unscheduled = false, allowDuplicate = false) {
    if (!gate.current.claim()) return;
    setBusy(true);
    setError("");
    try {
      if (taskId) {
        const latest = await getTask(db, taskId);
        if (
          !original ||
          !latest ||
          latest.revision !== original.revision ||
          latest.dueAt ||
          (await getReminder(db, taskId))
        )
          throw new Error(
            "This item changed. Close and reopen it before scheduling.",
          );
      }
      const input = quickReminderInput(
        title,
        date,
        hasTime,
        notify,
        recurrence,
        unscheduled,
        new Date(),
        original,
        followupMode,
      );
      if (!taskId && !allowDuplicate) {
        const duplicate = duplicateRequiringConfirmation(
          await listTasks(db),
          input.task,
          false,
        );
        if (duplicate) {
          Alert.alert("A similar task exists", duplicate.task.title, [
            { text: "Cancel", style: "cancel" },
            {
              text: "Review existing",
              onPress: () => router.replace(`/tasks/${duplicate.task.id}`),
            },
            {
              text: "Create separately",
              onPress: () => void save(unscheduled, true),
            },
          ]);
          return;
        }
      }
      const outcome = await saveTask(
        input.task,
        taskId,
        input.reminder,
        taskId ? undefined : newId.current,
        {backgroundScheduling:!taskId},
      );
      if(outcome.operationId)void notificationOperations.run(`${outcome.operationId}.form.savedAcknowledged`,async()=>{});
      gate.current.complete();
      Keyboard.dismiss();
      setSavedWhen(
        input.task.dueAt ? new Date(input.task.dueAt).toLocaleString() : null,
      );
      setSaved(
        unscheduled
          ? "Saved to Inbox"
          : input.reminder
            ? outcome.schedulingPending
              ? "Reminder saved · Notification scheduling pending"
              : outcome.reminderScheduled
              ? "Reminder saved · Notification scheduled"
              : "Task saved · Notification not scheduled. Check notification access in Settings."
            : "Task saved · Notifications off",
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not save. Please try again.",
      );
    } finally {
      gate.current.release();
      setBusy(false);
    }
  }
  function openPicker(which: "date" | "time") {
    Keyboard.dismiss();
    setDraft(new Date(date));
    setPicker(which);
  }
  function acceptPicker(d: Date) {
    const next = new Date(date);
    if (picker === "date")
      next.setFullYear(d.getFullYear(), d.getMonth(), d.getDate());
    else {
      next.setHours(d.getHours(), d.getMinutes(), 0, 0);
      setHasTime(true);
    }
    setDate(next);
    setPicker(null);
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          style={{
            padding: 20,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text style={[typography.heading, { flex: 1 }]}>
            {capture
              ? "Capture a thought"
              : taskId
                ? "Schedule reminder"
                : "New reminder"}
          </Text>
          <IconButton
            icon="chevron-down"
            label="Dismiss keyboard"
            testID="quick-keyboard-dismiss"
            onPress={() => Keyboard.dismiss()}
          />
          <IconButton
            icon="close"
            label="Close reminder"
            testID="quick-close"
            onPress={() => router.back()}
          />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            padding: 20,
            paddingTop: 0,
            gap: 12,
            paddingBottom: 40,
          }}
        >
          {saved ? (
            <>
              <Text testID="quick-saved" style={typography.heading}>
                {saved}
              </Text>
              <Text style={typography.body}>
                {title}
                {savedWhen ? ` · ${savedWhen}` : ""}
              </Text>
              <Button
                label="Done"
                testID="quick-done"
                onPress={() => router.back()}
              />
            </>
          ) : (
            <>
              <TextInput
                editable={!busy}
                autoFocus={!taskId}
                testID="quick-title"
                accessibilityLabel="Reminder title"
                placeholder={
                  capture
                    ? "Something to remember…"
                    : "What should I remind you about?"
                }
                placeholderTextColor={colors.textTertiary}
                value={title}
                onChangeText={setTitle}
                maxLength={200}
                multiline
                style={{
                  ...typography.subheading,
                  backgroundColor: colors.surface,
                  padding: 12,
                  borderRadius: 16,
                  minHeight: 56,
                }}
              />
              {!capture ? (
                <>
                  <View
                    style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}
                  >
                    <Button
                      label="In 30 minutes"
                      testID="quick-30m"
                      variant="secondary"
                      onPress={() => shortcut(30)}
                    />
                    <Button
                      label="In 1 hour"
                      variant="secondary"
                      onPress={() => shortcut(60)}
                    />
                  </View>
                  <View
                    style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}
                  >
                    {["Today", "Tomorrow"].map((label, i) => (
                      <Button
                        key={label}
                        label={label}
                        testID={`quick-${label.toLowerCase()}`}
                        variant="secondary"
                        onPress={() => {
                          const n = new Date();
                          const d = new Date(
                            n.getFullYear(),
                            n.getMonth(),
                            n.getDate() + i,
                            date.getHours(),
                            date.getMinutes(),
                          );
                          setDate(d);
                          Keyboard.dismiss();
                        }}
                      />
                    ))}
                    <Button
                      label="Pick date"
                      testID="quick-date"
                      variant="secondary"
                      onPress={() => openPicker("date")}
                    />
                    <Button
                      label={
                        hasTime
                          ? date.toLocaleTimeString([], {
                              hour: "numeric",
                              minute: "2-digit",
                            })
                          : "Choose time"
                      }
                      testID="quick-time"
                      variant="secondary"
                      onPress={() => openPicker("time")}
                    />
                  </View>
                  {picker ? (
                    <View
                      style={{
                        backgroundColor: colors.surface,
                        borderRadius: 16,
                        padding: 8,
                      }}
                    >
                      <DateTimePicker
                        value={draft}
                        mode={picker}
                        display={Platform.OS === "ios" ? "spinner" : "default"}
                        onChange={(e, d) => {
                          if (Platform.OS === "android") {
                            if (e.type === "set" && d) acceptPicker(d);
                            else setPicker(null);
                          } else if (d) setDraft(d);
                        }}
                      />
                      {Platform.OS === "ios" ? (
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <Button
                            label="Cancel"
                            variant="secondary"
                            onPress={() => setPicker(null)}
                          />
                          <Button
                            label="Use selection"
                            testID="quick-picker-done"
                            onPress={() => acceptPicker(draft)}
                          />
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                  <Text testID="quick-resolved" style={typography.bodySmall}>
                    {date.toLocaleDateString(undefined, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}{" "}
                    ·{" "}
                    {hasTime
                      ? date.toLocaleTimeString([], {
                          hour: "numeric",
                          minute: "2-digit",
                        })
                      : "Choose a time before saving"}
                  </Text>
                  <Pressable
                    testID="quick-more"
                    accessibilityRole="button"
                    accessibilityState={{ expanded: more }}
                    onPress={() => {
                      setMore(!more);
                      Keyboard.dismiss();
                    }}
                    style={{
                      minHeight: 44,
                      justifyContent: "center",
                      borderTopWidth: 0.5,
                      borderColor: colors.border,
                    }}
                  >
                    <Text style={typography.bodySmall}>
                      More options {more ? "−" : "+"} · Notifications{" "}
                      {notify ? "on" : "off"}
                      {recurrence !== "once" ? ` · ${recurrence}` : ""}
                    </Text>
                  </Pressable>
                  {more ? (
                    <>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <Text style={typography.subheading}>Notify me</Text>
                        <Switch
                          testID="quick-notify"
                          accessibilityLabel="Notify me"
                          value={notify}
                          onValueChange={setNotify}
                          trackColor={{ true: colors.primarySoft }}
                        />
                      </View>
                      <Text style={typography.caption}>Repeat</Text>
                      <View
                        style={{
                          flexDirection: "row",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        {(["once", "daily", "weekly", "monthly"] as const).map(
                          (r) => (
                            <Pressable
                              key={r}
                              testID={`quick-repeat-${r}`}
                              accessibilityRole="button"
                              accessibilityState={{
                                selected: recurrence === r,
                              }}
                              onPress={() => setRecurrence(r)}
                              style={{
                                padding: 12,
                                minHeight: 44,
                                borderRadius: 22,
                                backgroundColor:
                                  recurrence === r
                                    ? colors.primarySoft
                                    : colors.surface,
                              }}
                            >
                              <Text style={typography.bodySmall}>
                                {r === "once"
                                  ? "Never"
                                  : r[0].toUpperCase() + r.slice(1)}
                              </Text>
                            </Pressable>
                          ),
                        )}
                      </View>
                      {notify ? <FollowupModeSelector value={followupMode ?? null} onChange={setFollowupMode} /> : null}
                    </>
                  ) : null}
                </>
              ) : null}
              {error ? (
                <Text
                  testID="quick-error"
                  accessibilityRole="alert"
                  style={{ ...typography.bodySmall, color: colors.accent }}
                >
                  {error}
                </Text>
              ) : null}
              <Button
                testID="quick-create"
                label={
                  busy
                    ? "Saving…"
                    : capture
                      ? "Save to Inbox"
                      : notify
                        ? "Create reminder"
                        : "Create scheduled task"
                }
                disabled={busy || !title.trim() || (!capture && !hasTime)}
                onPress={() => void save(capture)}
              />
              {!capture && !taskId ? (
                <Button
                  label="Save to Inbox"
                  testID="quick-unscheduled"
                  variant="secondary"
                  disabled={busy || !title.trim()}
                  onPress={() => void save(true)}
                />
              ) : null}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
