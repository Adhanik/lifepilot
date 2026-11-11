import type { Task } from '@/features/tasks/task-model';
export function findTaskDuplicate(tasks: Task[], title: string, dueAt: string | null, recurrence: string): Task | null {
  const normalized = title.toLowerCase().replace(/\s+/g, ' ').trim();
  return tasks.find((task) => {
    if (task.status === 'completed' || task.dueAt !== dueAt) return false;
    const other = task.title.toLowerCase().replace(/\s+/g, ' ').trim();
    if (other === normalized) return true;
    const tokens = new Set(normalized.split(' ').filter((token) => token.length > 2));
    const otherTokens = other.split(' ').filter((token) => token.length > 2);
    const shared = otherTokens.filter((token) => tokens.has(token)).length;
    return shared > 0 && shared >= Math.min(tokens.size, otherTokens.length);
  }) ?? null;
}
