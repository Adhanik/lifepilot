import { Task, TaskInput } from './task-model';

export function prepareTaskInput(input: TaskInput): TaskInput {
  const title = input.title.trim();
  if (!title) throw new Error('Give your task a title.');
  if (title.length > 200) throw new Error('Keep the title to 200 characters or fewer.');
  const description = input.description?.trim() || null;
  if (description && description.length > 4000) throw new Error('Keep the description to 4,000 characters or fewer.');
  if (input.dueAt && Number.isNaN(Date.parse(input.dueAt))) throw new Error('Choose a valid due date.');
  return { ...input, title, description };
}

export function isOverdue(task: Task, now = new Date()): boolean {
  return task.status !== 'completed' && task.dueAt !== null && new Date(task.dueAt).getTime() < startOfToday(now).getTime();
}

export function isDueToday(task: Task, now = new Date()): boolean {
  if (!task.dueAt) return false;
  const date = new Date(task.dueAt);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return date >= startOfToday(now) && date < tomorrow;
}

export function formatDueDate(task: Task): string {
  if (!task.dueAt) return 'No deadline';
  const date = new Date(task.dueAt);
  const dateLabel = date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  if (!task.dueHasTime) return `Due ${dateLabel} · Any time`;
  const timeLabel = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return `Due ${dateLabel} · ${timeLabel}`;
}

export function groupTasks(tasks: Task[]): { overdue: Task[]; today: Task[]; upcoming: Task[]; unscheduled: Task[]; completed: Task[] } {
  const groups = { overdue: [] as Task[], today: [] as Task[], upcoming: [] as Task[], unscheduled: [] as Task[], completed: [] as Task[] };
  tasks.forEach((task) => {
    if (task.status === 'completed') groups.completed.push(task);
    else if (isOverdue(task)) groups.overdue.push(task);
    else if (isDueToday(task)) groups.today.push(task);
    else if (task.dueAt) groups.upcoming.push(task);
    else groups.unscheduled.push(task);
  });
  return groups;
}

function startOfToday(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
