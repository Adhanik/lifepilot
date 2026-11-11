import { TaskForm } from '@/features/tasks/components/TaskForm';
import { useLocalSearchParams } from 'expo-router';
import type { TaskInput } from '@/features/tasks/task-model';
import type { ReminderInput } from '@/features/reminders/reminder-model';

export default function NewTaskScreen() {
  const params = useLocalSearchParams<{ task?: string; reminder?: string; proposalId?: string }>();
  const draft = params.task ? { task: JSON.parse(params.task) as TaskInput, reminder: params.reminder ? JSON.parse(params.reminder) as ReminderInput : null, proposalId: params.proposalId } : undefined;
  return <TaskForm draft={draft} />;
}
