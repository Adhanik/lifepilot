import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Task } from '../task-model';
import { useTasks } from '../TaskContext';
import { formatDueDate, isOverdue } from '../task-utils';
import { Badge, Card } from '@/components/ui';
import { colors, radii, spacing, typography } from '@/theme';

export function TaskCard({ task }: { task: Task }) {
  const { changeStatus } = useTasks();
  const completed = task.status === 'completed';
  const overdue = isOverdue(task);

  return (
    <Card style={styles.card}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: completed }}
        accessibilityLabel={completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
        testID={completed ? `reopen-${task.title}` : `complete-${task.title}`}
        onPress={() => void changeStatus(task.id, completed ? 'active' : 'completed')}
        style={({ pressed }) => [styles.checkbox, completed && styles.checked, pressed && styles.pressed]}
      >
        {completed ? <Ionicons name="checkmark" size={17} color={colors.white} /> : null}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${task.title}`}
        testID={`task-${task.title}`}
        onPress={() => router.push(`/tasks/${task.id}`)}
        style={({ pressed }) => [styles.content, pressed && styles.pressed]}
      >
        <Text style={[typography.subheading, completed && styles.completed]}>{task.title}</Text>
        <Text testID={`task-due-${task.title}`} style={[typography.bodySmall, overdue && styles.overdue]}>{formatDueDate(task)}{task.category ? ` · ${task.category}` : ''}</Text>
        <View style={styles.badges}>
          <Badge label={completed ? 'COMPLETED' : task.status === 'waiting' ? 'WAITING' : task.priority === 'none' ? 'ACTIVE' : task.priority.toUpperCase()} tone={completed || task.status === 'waiting' ? 'neutral' : overdue || task.priority === 'high' ? 'orange' : 'green'} />
        </View>
      </Pressable>
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  checkbox: { width: 32, height: 32, borderRadius: radii.pill, borderWidth: 1.5, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.primary },
  content: { flex: 1, gap: spacing.xs },
  completed: { textDecorationLine: 'line-through', color: colors.textSecondary },
  overdue: { color: colors.accent },
  badges: { marginTop: spacing.xs },
  pressed: { opacity: 0.65 },
});
