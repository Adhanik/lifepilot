import { Pressable, Text, View } from "react-native";
import { router } from "expo-router";
import {
  Card,
  EmptyState,
  Screen,
  SectionHeader,
  Button,
} from "@/components/ui";
import { IconButton } from "@/components/ui/IconButton";
import { QuickAddButton } from "@/components/ui/QuickAddButton";
import { TaskCard } from "@/features/tasks/components/TaskCard";
import { useTasks } from "@/features/tasks/TaskContext";
import { groupTasks } from "@/features/tasks/task-utils";
import { colors, typography } from "@/theme";
export default function HomeScreen() {
  const { tasks, reminders, error, loadState, retryLoad } = useTasks();
  const groups = groupTasks(tasks, reminders);
  const now = new Date();
  return (
    <Screen
      title={
        now.getHours() < 12
          ? "Good morning."
          : now.getHours() < 18
            ? "Good afternoon."
            : "Good evening."
      }
      eyebrow={now.toLocaleDateString(undefined, {
        weekday: "long",
        month: "long",
        day: "numeric",
      })}
      action={
        <IconButton
          icon="settings-outline"
          label="Settings"
          testID="home-settings"
          onPress={() => router.navigate("/settings/preferences")}
        />
      }
      floating={<QuickAddButton />}
    >
      {loadState === "loading" ? <Text testID="task-load-pending" style={typography.bodySmall}>Loading saved tasks…</Text> : null}
      <Card
        style={{
          backgroundColor: colors.primarySoft,
          borderWidth: 0,
          gap: 8,
          padding: 14,
          marginBottom: 16,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={typography.subheading}>What’s on your mind?</Text>
            <Pressable
              testID="home-type"
              accessibilityRole="button"
              accessibilityLabel="Type to Assistant"
              onPress={() => router.push("/assistant")}
              style={{ minHeight: 44, justifyContent: "center" }}
            >
              <Text style={{ ...typography.bodySmall, color: colors.text }}>
                Type a message →
              </Text>
            </Pressable>
          </View>
          <IconButton
            icon="mic"
            label="Speak to LifePilot"
            testID="home-voice"
            onPress={() => router.navigate("/voice")}
          />
        </View>
      </Card>
      {groups.overdue.length ? (
        <View style={{ marginBottom: 20 }}>
          <Button
            label={`${groups.overdue.length} overdue · Review in Tasks`}
            variant="secondary"
            onPress={() => router.push("/tasks")}
          />
        </View>
      ) : null}
      <SectionHeader title="Today" detail={loadState === "loading" || loadState === "error" ? "Not yet verified" : `${groups.today.length} left`} />
      <View style={{ gap: 8, marginTop: 12 }}>
        {groups.today.map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            today={groups.today.some((t) => t.id === task.id)}
          />
        ))}
      </View>
      {!groups.today.length && (loadState === "loaded" || loadState === "empty") ? (
        <EmptyState
          title="A little breathing room"
          description="Your reminders for today will appear here."
        />
      ) : null}
      <View style={{ marginTop: 20, gap: 12 }}>
        <SectionHeader title="Upcoming" detail="Next on your list" />
        {groups.upcoming.slice(0, 4).map((task) => (
          <TaskCard
            key={task.id}
            task={task}
            today={groups.today.some((t) => t.id === task.id)}
          />
        ))}
        {!groups.upcoming.length && (loadState === "loaded" || loadState === "empty") ? (
          <Text style={typography.bodySmall}>
            Nothing scheduled yet. Add a reminder whenever you’re ready.
          </Text>
        ) : null}
      </View>
      {error ? <View testID="task-load-error"><EmptyState title="Tasks unavailable" description={error} /><Button testID="task-load-retry" label="Retry loading tasks" onPress={retryLoad} /></View> : null}
    </Screen>
  );
}
