import type { Task, TaskInput } from '@/features/tasks/task-model';

export type TaskDuplicate = { task: Task; kind: 'strong' | 'possible' };

function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/^remind\s+me(?:\s+(?:to|about|for))?\s+/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function findTaskDuplicate(tasks: Task[], title: string, dueAt: string | null): TaskDuplicate | null {
  const normalized = normalizeTitle(title);
  for (const task of tasks) {
    if (task.status === 'completed') continue;
    const sameDay = task.dueAt && dueAt ? new Date(task.dueAt).toDateString() === new Date(dueAt).toDateString() : task.dueAt === dueAt;
    if (!sameDay) continue;
    const other = normalizeTitle(task.title);
    const ignored = new Set(['a', 'an', 'the', 'to', 'from', 'about']);
    const tokens = new Set(normalized.split(' ').filter((token) => token.length > 2 && !ignored.has(token)));
    const otherTokens = other.split(' ').filter((token) => token.length > 2 && !ignored.has(token));
    const shared = otherTokens.filter((token) => tokens.has(token)).length;
    if (other !== normalized && !(shared > 0 && shared >= Math.min(tokens.size, otherTokens.length))) continue;
    return { task, kind: task.dueAt === dueAt ? 'strong' : 'possible' };
  }
  return null;
}

export function duplicateRequiringConfirmation(tasks: Task[], input: TaskInput, allowDuplicate = false): TaskDuplicate | null {
  return allowDuplicate ? null : findTaskDuplicate(tasks, input.title, input.dueAt);
}
