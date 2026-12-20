import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Keyboard, Pressable, Text, TextInput, View } from "react-native";
import { Screen, EmptyState, Button } from "@/components/ui";
import { QuickAddButton } from "@/components/ui/QuickAddButton";
import { TaskCard } from "@/features/tasks/components/TaskCard";
import { useTasks } from "@/features/tasks/TaskContext";
import { groupTasks } from "@/features/tasks/task-utils";
import { colors, typography } from "@/theme";
const filters = [
  "All",
  "Today",
  "Upcoming",
  "Overdue",
  "Unscheduled",
  "Completed",
] as const;
export default function TasksScreen() {
  const { tasks, reminders, error, loadState, retryLoad } = useTasks();
  const [more, setMore] = useState(false);
  const [history, setHistory] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof filters)[number]>("All");
  const groups = groupTasks(
    tasks.filter((t) =>
      t.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    ),
    reminders,
  );
  const sections = [
    { name: "Overdue", items: groups.overdue },
    { name: "Today", items: groups.today },
    { name: "Upcoming", items: groups.upcoming },
    { name: "Unscheduled", items: groups.unscheduled },
    { name: "Completed", items: groups.completed },
  ].filter((s) => (filter === "All" || s.name === filter) && s.items.length);
  return (
    <Screen title="Tasks" floating={<QuickAddButton />}>
      {loadState === "loading" ? <Text testID="task-load-pending" style={typography.bodySmall}>Loading saved tasks…</Text> : null}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: colors.surface,
          borderRadius: 12,
          paddingLeft: 12,
          marginBottom: 10,
        }}
      >
        <Ionicons
          name="search-outline"
          size={19}
          color={colors.textSecondary}
        />
        <TextInput
          testID="task-search"
          accessibilityLabel="Search tasks"
          placeholder="Search reminders"
          value={query}
          onChangeText={setQuery}
          placeholderTextColor={colors.textTertiary}
          style={{
            ...typography.body,
            backgroundColor: colors.surface,
            borderRadius: 14,
            padding: 10,
            minHeight: 44,
            flex: 1,
          }}
          returnKeyType="search"
          onSubmitEditing={() => Keyboard.dismiss()}
          clearButtonMode="while-editing"
        />
      </View>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 8,
          marginBottom: 14,
        }}
      >
        {filters
          .filter((f) => more || ["All", "Today", "Upcoming"].includes(f))
          .map((f) => (
            <Pressable
              key={f}
              testID={`filter-${f}`}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === f }}
              onPress={() => {
                setFilter(f);
                Keyboard.dismiss();
              }}
              style={{
                minHeight: 44,
                justifyContent: "center",
                paddingHorizontal: 10,
                borderRadius: 10,
                backgroundColor: filter === f ? colors.primary : colors.surface,
              }}
            >
              <Text
                style={{
                  color: filter === f ? colors.white : colors.text,
                  fontWeight: "600",
                }}
              >
                {f}
              </Text>
            </Pressable>
          ))}
        <Pressable
          testID="filters-more"
          accessibilityRole="button"
          accessibilityLabel="More task filters"
          accessibilityState={{ expanded: more }}
          onPress={() => {
            setMore(!more);
            Keyboard.dismiss();
          }}
          style={{
            minHeight: 44,
            minWidth: 44,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor:
              more || !["All", "Today", "Upcoming"].includes(filter)
                ? colors.primarySoft
                : colors.surface,
            borderRadius: 10,
          }}
        >
          <Ionicons name="options-outline" size={21} color={colors.text} />
        </Pressable>
      </View>
      {sections.map((s) => (
        <View key={s.name} style={{ gap: 8, marginBottom: 24 }}>
          <Pressable
            disabled={s.name !== "Completed" || filter !== "All"}
            accessibilityRole={
              s.name === "Completed" && filter === "All" ? "button" : "header"
            }
            accessibilityState={
              s.name === "Completed" && filter === "All"
                ? { expanded: history }
                : undefined
            }
            testID={`section-${s.name}`}
            onPress={() => setHistory(!history)}
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Text style={typography.subheading}>
              {s.name} <Text style={typography.caption}>{s.items.length}</Text>
              {s.name === "Completed" && filter === "All"
                ? history
                  ? "  −"
                  : "  +"
                : ""}
            </Text>
          </Pressable>
          {(s.name === "Completed" && filter === "All" && !history
            ? []
            : s.items
          ).map((t) => (
            <TaskCard key={t.id} task={t} today={s.name === "Today"} />
          ))}
        </View>
      ))}
      {!sections.length && (loadState === "loaded" || loadState === "empty") ? (
        <EmptyState
          title={query ? "No matching reminders" : "All clear here"}
          description={
            query
              ? "Try another title or filter."
              : "Add a reminder whenever you need one."
          }
        />
      ) : null}
      {error ? <View testID="task-load-error"><EmptyState title="Tasks unavailable" description={error} /><Button testID="task-load-retry" label="Retry loading tasks" onPress={retryLoad} /></View> : null}
    </Screen>
  );
}
