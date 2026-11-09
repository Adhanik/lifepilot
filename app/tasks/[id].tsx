import { useLocalSearchParams } from 'expo-router';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, EmptyState } from '@/components/ui';
import { colors, spacing } from '@/theme';
import { TaskForm } from '@/features/tasks/components/TaskForm';
import { useTasks } from '@/features/tasks/TaskContext';

export default function EditTaskScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { tasks } = useTasks();
  const task = tasks.find((item) => item.id === id);
  if (!task) return <SafeAreaView style={{ flex: 1, backgroundColor: colors.background, padding: spacing.xl }}><EmptyState title="Task not found" description="This task may have been deleted. Return to Tasks to see your current list." icon="search-outline" /><Button label="Back to tasks" onPress={() => router.back()} /></SafeAreaView>;
  return <TaskForm task={task} />;
}
