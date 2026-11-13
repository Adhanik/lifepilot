import type { Reminder } from './reminder-model';
import type { Task } from '@/features/tasks/task-model';

export type PendingRequest = { identifier: string; reminderId?: unknown };

export function planLateCompletion(
  reminder: Reminder | undefined,
  task: Task | undefined,
  requests: PendingRequest[],
  now: Date,
) {
  if (!reminder) return { cancel: [], retainedId: null };
  const eligible = !!task && task.status !== 'completed' && !task.deletedAt &&
    reminder.status === 'scheduled' && !!reminder.nextAt && new Date(reminder.nextAt) > now;
  const matching = requests.filter((request) => request.reminderId === reminder.id);
  const retained = eligible ? matching.find((request) => request.identifier === reminder.notificationId) ?? matching[0] : undefined;
  return {
    cancel: matching.filter((request) => request.identifier !== retained?.identifier).map((request) => request.identifier),
    retainedId: retained?.identifier ?? null,
  };
}
