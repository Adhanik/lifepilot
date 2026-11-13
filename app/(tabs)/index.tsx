import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, EmptyState, Screen, SectionHeader } from '@/components/ui';
import { TaskCard } from '@/features/tasks/components/TaskCard';
import { useTasks } from '@/features/tasks/TaskContext';
import { groupTasks } from '@/features/tasks/task-utils';
import { colors, radii, spacing, typography } from '@/theme';

export default function HomeScreen() {
  const { tasks, reminders, error } = useTasks();
  const groups = groupTasks(tasks, reminders);
  const active = tasks.filter((task) => task.status !== 'completed');
  const focus = [...groups.overdue, ...groups.today];
  const nextUp = groups.unscheduled.slice(0, 3);
  const upcoming = groups.upcoming.slice(0, 3);

  return (
    <Screen eyebrow="YOUR DAY, AT A GLANCE" title="Good morning." description="A little clarity goes a long way. Here’s what deserves your attention.">
      <Card muted style={styles.summaryCard}>
        <View style={styles.pilotMark}><Ionicons name="navigate" size={22} color={colors.primary} /></View>
        <Text style={styles.summaryTitle}>Make space for what matters.</Text>
        <View style={styles.summaryStats}>
          <View><Text style={styles.statNumber}>{active.length}</Text><Text style={styles.statLabel}>ACTIVE</Text></View>
          <View style={styles.statDivider} /><View><Text style={styles.statNumber}>{groups.today.length}</Text><Text style={styles.statLabel}>DUE TODAY</Text></View>
          <View style={styles.statDivider} /><View><Text style={styles.statNumber}>{groups.overdue.length}</Text><Text style={styles.statLabel}>OVERDUE</Text></View>
        </View>
      </Card>
      <View style={styles.section}><SectionHeader title="Today’s focus" detail={`${focus.length} ${focus.length === 1 ? 'item' : 'items'}`} />
        <View style={styles.list}>{focus.map((task) => <TaskCard key={task.id} task={task} />)}</View>
        {!focus.length && !error ? <EmptyState title="You’re clear for today" description="Tasks due today will appear here. You can also capture something without a deadline." /> : null}
      </View>
      <View style={styles.section}><SectionHeader title="Next up" detail={`${upcoming.length + nextUp.length} shown · Tasks shows all`} />
        <Button label="See all upcoming" variant="secondary" onPress={() => router.push('/tasks')} />
        <View style={styles.list}>{[...upcoming, ...nextUp].map((task) => <TaskCard key={task.id} task={task} />)}</View>
        {!nextUp.length && !upcoming.length ? <Text style={typography.bodySmall}>No upcoming tasks yet.</Text> : null}
      </View>
      {error ? <EmptyState title="Tasks unavailable" description={error} icon="alert-circle-outline" /> : null}
      <Button label="New task" onPress={() => router.push('/tasks/new')} style={styles.newButton} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  newButton: { marginTop: spacing.xxl },
  summaryCard: { padding: spacing.xl, gap: spacing.md },
  summaryTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pilotMark: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  summaryTitle: { ...typography.heading, fontSize: 24, lineHeight: 30, maxWidth: 280, marginTop: spacing.sm },
  summaryText: { ...typography.body, color: colors.textSecondary },
  summaryStats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.lg, marginTop: spacing.sm },
  statNumber: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.primary },
  statLabel: { ...typography.label, fontSize: 9, marginTop: spacing.xs },
  statDivider: { width: 1, height: 32, backgroundColor: colors.border },
  section: { marginTop: spacing.xxl, gap: spacing.md },
  list: { gap: spacing.md },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  itemCheck: { width: 22, height: 22, borderRadius: radii.pill, borderWidth: 1.5, borderColor: colors.border },
  itemContent: { flex: 1, gap: spacing.xs },
  itemMeta: { marginBottom: spacing.sm },
  routineCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  routineIcon: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  routineContent: { flex: 1, gap: spacing.xs },
  previewNote: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginTop: spacing.xxl, paddingHorizontal: spacing.sm },
  previewText: { ...typography.caption, flex: 1 },
});
