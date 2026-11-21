import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from './reminder-model';

export type NativeRequest = { identifier: string; taskId?: unknown; reminderId?: unknown };
export type FollowupRequestState = { reminderId: string; key: string; notificationId: string };
export function planReconciliation(reminders: Reminder[], tasks: Task[], pending: NativeRequest[], delivered: NativeRequest[], now: Date, timezone: string, occurrenceRequests: FollowupRequestState[] = []) {
  const knownIds = new Set(reminders.map((reminder) => reminder.id));
  const activeIds = new Set(reminders.filter((reminder) => tasks.some((task) => task.id === reminder.taskId && task.status !== 'completed' && !task.deletedAt)).map((reminder) => reminder.id));
  const followupIds = new Set(reminders.filter((reminder) => !!reminder.occurrenceKey).map((reminder) => reminder.id));
  const orphanIds = new Set(pending.concat(delivered).filter((request) => typeof request.taskId === 'string' && reminders.some((reminder) => reminder.taskId === request.taskId) && typeof request.reminderId === 'string' && !knownIds.has(request.reminderId)).map((request) => request.reminderId as string));
  const obsolete = (request: NativeRequest) => typeof request.reminderId === 'string' && (orphanIds.has(request.reminderId) || (knownIds.has(request.reminderId) && !activeIds.has(request.reminderId)));
  const reschedule = reminders.filter((reminder) => {
    const task = tasks.find((item) => item.id === reminder.taskId);
    if (!task) return false;
    if (followupIds.has(reminder.id)) {
      if (task.status === 'completed') return true;
      const current = occurrenceRequests.filter((request) => request.reminderId === reminder.id);
      return current.length === 0 || current.some((request) => !pending.some((item) => item.identifier === request.notificationId) && !delivered.some((item) => item.identifier === request.notificationId));
    }
    const due = reminder.nextAt ? new Date(reminder.nextAt) : null;
    const nativeExists = pending.some((item) => item.identifier === reminder.notificationId);
    return task.status === 'completed' || !reminder.notificationId || !nativeExists || !due || due <= now || reminder.timezone !== timezone || reminder.status !== 'scheduled';
  }).map((reminder) => reminder.id);
  return { cancelPending: pending.filter(obsolete).map((item) => item.identifier), dismissDelivered: delivered.filter(obsolete).map((item) => item.identifier), reschedule };
}
