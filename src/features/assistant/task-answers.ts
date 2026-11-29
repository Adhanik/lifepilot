import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';
import { groupTasks } from '@/features/tasks/task-utils';

export function deterministicTaskAnswer(message: string, tasks: Task[], _reminders: Record<string, Reminder>, now = new Date()): string | null {
  tasks = tasks.filter(task => !task.deletedAt).map(task => {
    const reminder = _reminders[task.id];
    return reminder && reminder.recurrence !== 'once' && reminder.nextAt ? { ...task, dueAt: reminder.nextAt } : task;
  });
  const groups = groupTasks(tasks, {}, now);
  const lower = message.toLowerCase();
  let relevant: Task[] | null = null;
  let label = '';

  // Existing patterns
  if (/overdue|late/.test(lower)) { relevant = groups.overdue; label = 'overdue'; }
  else if (/today|right now|focus/.test(lower) && /what|show|list|tasks|focus/.test(lower)) { relevant = [...groups.overdue, ...groups.today]; label = 'today'; }
  else if (/tomorrow/.test(lower) && /what|show|list|tasks|planned/.test(lower) && !/remind|create|add|schedule/.test(lower)) { relevant = tasks.filter((task) => task.dueAt && isTomorrow(new Date(task.dueAt), now) && task.status !== 'completed'); label = 'tomorrow'; }
  else if (/high.priority|important/.test(lower)) { relevant = tasks.filter((task) => task.priority === 'high' && task.status !== 'completed'); label = 'high priority'; }
  // New patterns for 3.2
  else if (/this week|this week's/i.test(lower) && /what|show|list|tasks/.test(lower)) {
    const start = startOfToday(now);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
    relevant = tasks.filter(t => t.dueAt && new Date(t.dueAt) >= start && new Date(t.dueAt) < end && t.status !== 'completed');
    label = 'this week';
  }
  else if (/upcoming|next/.test(lower) && /what|show|list|tasks/.test(lower)) {
    relevant = groups.upcoming.slice(0, 10);
    label = 'upcoming';
  }
  else if (/waiting|on hold|pending/.test(lower) && /what|show|list|tasks/.test(lower)) {
    relevant = tasks.filter(t => t.status === 'waiting');
    label = 'waiting';
  }
  else if (/unscheduled|no deadline|without.*deadline|without.*due|inbox/.test(lower) && /what|show|list|tasks/.test(lower)) {
    relevant = groups.unscheduled;
    label = 'unscheduled';
  }
  else if (/completed|done|finished/.test(lower) && /what|show|list|tasks/.test(lower)) {
    relevant = groups.completed.slice(0, 10);
    label = 'completed';
  }
  else if (/(work|personal|health|home|relationships?).*(?:tasks?|items?)|(?:tasks?|items?).*(?:work|personal|health|home|relationships?)/i.test(lower)) {
    const category = lower.includes('work') ? 'Work' : lower.includes('personal') ? 'Personal' : lower.includes('health') ? 'Health' : lower.includes('home') ? 'Home' : 'Relationships';
    relevant = tasks.filter(t => t.category === category && t.status !== 'completed');
    label = `${category.toLowerCase()}`;
  }

  if (!relevant) return null;
  if (!relevant.length) return `You have no ${label} tasks.`;
  return `Your ${label} tasks:\n${relevant.map((task) => `• ${task.title}${task.dueAt ? ` — ${new Date(task.dueAt).toLocaleString()}` : ''}${task.priority === 'high' ? ' (high priority)' : ''}`).join('\n')}`;
}

function isTomorrow(date: Date, now: Date) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
  return date >= start && date < end;
}

function startOfToday(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
