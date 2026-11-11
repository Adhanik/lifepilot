import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';
import { groupTasks } from '@/features/tasks/task-utils';
export function deterministicTaskAnswer(message: string, tasks: Task[], _reminders: Record<string, Reminder>, now = new Date()): string | null {
  const groups = groupTasks(tasks);
  const lower = message.toLowerCase();
  let relevant: Task[] | null = null;
  let label = '';
  if (/overdue|late/.test(lower)) { relevant = groups.overdue; label = 'overdue'; }
  else if (/today|right now|focus/.test(lower) && /what|show|list|tasks|focus/.test(lower)) { relevant = [...groups.overdue, ...groups.today]; label = 'today'; }
  else if (/tomorrow/.test(lower) && /what|show|list|tasks|planned/.test(lower) && !/remind|create|add|schedule/.test(lower)) { relevant = tasks.filter((task) => task.dueAt && isTomorrow(new Date(task.dueAt), now) && task.status !== 'completed'); label = 'tomorrow'; }
  else if (/high.priority|important/.test(lower)) { relevant = tasks.filter((task) => task.priority === 'high' && task.status !== 'completed'); label = 'high priority'; }
  if (!relevant) return null;
  if (!relevant.length) return `You have no ${label} tasks.`;
  return `Your ${label} tasks:\n${relevant.map((task) => `• ${task.title}${task.dueAt ? ` — ${new Date(task.dueAt).toLocaleString()}` : ''}${task.priority === 'high' ? ' (high priority)' : ''}`).join('\n')}`;
}
function isTomorrow(date: Date, now: Date) { const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1); const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1); return date >= start && date < end; }
