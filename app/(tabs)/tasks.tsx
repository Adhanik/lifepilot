import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { Badge, Card, Screen, SectionHeader } from '@/components/ui';
import { colors, radii, spacing, typography } from '@/theme';

const tasks = [
  { title: 'Review weekly priorities', category: 'Personal', status: 'Planned', tone: 'green' as const, icon: 'calendar-outline' },
  { title: 'Book annual check-up', category: 'Health · Due Friday', status: 'Deadline', tone: 'orange' as const, icon: 'time-outline' },
  { title: 'Reply to Sam about the trip', category: 'Relationships', status: 'Waiting', tone: 'neutral' as const, icon: 'chatbubble-ellipses-outline' },
] as const;

export default function TasksScreen() {
  return (
    <Screen eyebrow="STAY ON COURSE" title="Tasks" description="One clear home for your commitments, from captured to complete.">
      <View style={styles.overview}>
        <Card muted style={styles.overviewItem}>
          <Text style={styles.overviewNumber}>03</Text>
          <Text style={typography.caption}>Active</Text>
        </Card>
        <Card muted style={styles.overviewItem}>
          <Text style={styles.overviewNumber}>01</Text>
          <Text style={typography.caption}>Waiting</Text>
        </Card>
        <Card muted style={styles.overviewItem}>
          <Text style={styles.overviewNumber}>00</Text>
          <Text style={typography.caption}>Completed</Text>
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader title="Your tasks" detail="Sample content" />
        <View style={styles.list}>
          {tasks.map((task) => (
            <Card key={task.title} style={styles.taskCard}>
              <View style={styles.taskTop}>
                <View style={styles.iconWrap}>
                  <Ionicons name={task.icon} size={20} color={colors.primary} />
                </View>
                <Badge label={task.status} tone={task.tone} />
              </View>
              <Text style={typography.subheading}>{task.title}</Text>
              <View style={styles.taskFooter}>
                <Text style={typography.bodySmall}>{task.category}</Text>
                <Ionicons name="ellipsis-horizontal" size={20} color={colors.textTertiary} />
              </View>
            </Card>
          ))}
        </View>
      </View>

      <Card muted style={styles.emptyHint}>
        <Ionicons name="add-circle-outline" size={28} color={colors.primary} />
        <Text style={typography.subheading}>Capture your next task</Text>
        <Text style={[typography.bodySmall, styles.centerText]}>Manual task creation will be enabled in a future milestone. Nothing on this screen is saved.</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  overview: { flexDirection: 'row', gap: spacing.md },
  overviewItem: { flex: 1, alignItems: 'center', gap: spacing.xs, padding: spacing.md },
  overviewNumber: { fontSize: 26, lineHeight: 32, fontWeight: '700', color: colors.primary },
  section: { marginTop: spacing.xxl, gap: spacing.md },
  list: { gap: spacing.md },
  taskCard: { gap: spacing.md },
  taskTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconWrap: { width: 38, height: 38, borderRadius: radii.sm, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  taskFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.md },
  emptyHint: { alignItems: 'center', gap: spacing.sm, marginTop: spacing.xxl, padding: spacing.xl },
  centerText: { textAlign: 'center' },
});
