import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, EmptyState, Screen, SectionHeader } from '@/components/ui';
import { TaskCard } from '@/features/tasks/components/TaskCard';
import { useTasks } from '@/features/tasks/TaskContext';
import { groupTasks } from '@/features/tasks/task-utils';
import { Task } from '@/features/tasks/task-model';
import { colors, spacing, typography } from '@/theme';

export default function TasksScreen() {
  const { tasks, reminders, error } = useTasks();
  const groups = groupTasks(tasks, reminders);
  const active = tasks.filter((task) => task.status === 'active');
  const waiting = tasks.filter((task) => task.status === 'waiting');
  const sections: [string, Task[]][] = [['Overdue', groups.overdue], ['Today', groups.today], ['Upcoming', groups.upcoming], ['No deadline', groups.unscheduled]];

  return <Screen eyebrow="STAY ON COURSE" title="Tasks" description="One clear home for your commitments, from captured to complete.">
    <View style={styles.overview}><Card muted style={styles.overviewItem}><Text style={styles.overviewNumber}>{active.length}</Text><Text style={typography.caption}>Active</Text></Card><Card muted style={styles.overviewItem}><Text style={styles.overviewNumber}>{waiting.length}</Text><Text style={typography.caption}>Waiting</Text></Card><Card muted style={styles.overviewItem}><Text style={styles.overviewNumber}>{groups.completed.length}</Text><Text style={typography.caption}>Completed</Text></Card></View>
    <Button label="New task" onPress={() => router.push('/tasks/new')} />
    {error ? <EmptyState title="Tasks unavailable" description={error} icon="alert-circle-outline" /> : null}
    {!tasks.length && !error ? <EmptyState title="Your list is ready" description="Create your first task. It will stay on this device and be available offline." icon="add-circle-outline" /> : null}
    {sections.map(([title, items]) => items.length ? <View key={title} style={styles.section}><SectionHeader title={title} detail={String(items.length)} /><View style={styles.list}>{items.map((task) => <TaskCard key={task.id} task={task} />)}</View></View> : null)}
    {groups.completed.length ? <View style={styles.section}><SectionHeader title="Completed" detail={String(groups.completed.length)} /><View style={styles.list}>{groups.completed.map((task) => <TaskCard key={task.id} task={task} />)}</View></View> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  overview: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.lg },
  overviewItem: { flex: 1, alignItems: 'center', gap: spacing.xs, padding: spacing.md },
  overviewNumber: { fontSize: 26, lineHeight: 32, fontWeight: '700', color: colors.primary },
  section: { marginTop: spacing.xxl, gap: spacing.md },
  list: { gap: spacing.md },
});
