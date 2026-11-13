import type { Task, TaskInput } from '@/features/tasks/task-model';

export type TaskDuplicate = { task: Task; kind: 'strong' | 'possible' };

export function normalizeTaskTitle(title: string): string {
  return title.toLowerCase().replace(/^remind\s+me(?:\s+(?:to|about|for))?\s+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function findTaskDuplicate(tasks: Task[], title: string, dueAt: string | null): TaskDuplicate | null {
  const normalized = normalizeTaskTitle(title);
  for (const task of tasks) {
    if (task.status === 'completed') continue;
    const sameDay = task.dueAt && dueAt ? new Date(task.dueAt).toDateString() === new Date(dueAt).toDateString() : task.dueAt === dueAt;
    if (!sameDay) continue;
    const other = normalizeTaskTitle(task.title);
    const ignored = new Set(['a', 'an', 'the', 'to', 'from', 'about']);
    const tokens = new Set(normalized.split(' ').filter((token) => token.length > 2 && !ignored.has(token)));
    const otherTokens = other.split(' ').filter((token) => token.length > 2 && !ignored.has(token));
    const shared = otherTokens.filter((token) => tokens.has(token)).length;
    const closeSpelling = tokens.size === otherTokens.length && [...tokens].every((token) => otherTokens.some((otherToken) => distanceWithinOne(token, otherToken)));
    if (other !== normalized && !(shared > 0 && shared >= Math.min(tokens.size, otherTokens.length)) && !closeSpelling) continue;
    return { task, kind: task.dueAt === dueAt ? 'strong' : 'possible' };
  }
  return null;
}

function distanceWithinOne(a: string, b: string): boolean {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0]; previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = old;
    }
  }
  return previous[b.length] <= 1;
}

export function duplicateRequiringConfirmation(tasks: Task[], input: TaskInput, allowDuplicate = false): TaskDuplicate | null {
  return allowDuplicate ? null : findTaskDuplicate(tasks, input.title, input.dueAt);
}
