import type { AssistantResponse } from './assistant-schema';
import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';
import { resolveTaskDraft } from './task-draft';
import { normalizeTaskTitle } from './duplicate-detection';

export function resolveTaskEdit(message: string, tasks: Task[], reminders: Record<string, Reminder>, now = new Date()): AssistantResponse | null {
  const cancel = message.match(/cancel\s+(?:my\s+)?(.+?)\s+reminder$/i);
  const move = message.match(/(?:move|change|reschedule)\s+(?:my\s+)?(.+?)\s+(?:reminder\s+)?(?:to\s+)?(.+)$/i);
  const rename = message.match(/rename\s+(?:my\s+)?(.+?)\s+(?:reminder\s+)?to\s+(.+)$/i);
  const earlier = message.match(/remind\s+me\s+(\d+)\s+minutes?\s+earlier\s+instead/i);
  if (!cancel && !move && !rename && !earlier) return null;
  const query = (cancel ?? move ?? rename)?.[1]?.trim();
  const matches = query ? tasks.filter((task) => task.status !== 'completed' && normalizeTaskTitle(task.title).includes(normalizeTaskTitle(query))) : tasks.filter((task) => task.status !== 'completed' && reminders[task.id]);
  if (matches.length !== 1) return { type: 'clarification', message: matches.length ? 'More than one task matches. Open the task you want to change and edit it there, or include its exact title.' : 'I could not find that active task.' };
  const task = matches[0];
  const reminder = reminders[task.id] ?? null;
  if (cancel) return { type: 'proposal', message: `Cancel the notification for “${task.title}”?\nThe task itself will remain saved.`, action: { type: 'cancel_reminder', taskId: task.id } };
  if (earlier && reminder) return { type: 'clarification', message: `A ${earlier[1]}-minute offset is not supported by the current reminder settings. Choose 15 minutes, 1 hour, or a custom reminder time.` };
  if (rename) return { type: 'proposal', message: `Title: ${task.title}\nNew title: ${rename[2].trim()}`, action: { type: 'update_task', taskId: task.id, task: { ...task, title: rename[2].trim() }, reminder } };
  if (move) {
    if (reminder?.recurrence && reminder.recurrence !== 'once') return { type: 'clarification', message: 'This changes the entire recurring series; individual occurrence exceptions are not supported. Confirm in the task editor if you want to change the whole series.' };
    const parsed = resolveTaskDraft(`Remind me to ${move[2]}`, null, now);
    if (!parsed || parsed.response.type !== 'proposal' || parsed.response.action.type !== 'create_task' || !parsed.response.action.task.dueAt) return { type: 'clarification', message: 'Choose an exact new date and time.' };
    return { type: 'proposal', message: `${task.title}\nPrevious: ${task.dueAt ? new Date(task.dueAt).toLocaleString() : 'No due date'}\nNew: ${new Date(parsed.response.action.task.dueAt).toLocaleString()}`, action: { type: 'update_task', taskId: task.id, task: { ...task, dueAt: parsed.response.action.task.dueAt, dueHasTime: true }, reminder } };
  }
  return null;
}
