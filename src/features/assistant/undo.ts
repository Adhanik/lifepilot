import type { SQLiteDatabase } from 'expo-sqlite';
import { getTask } from '@/features/tasks/task-repository';

const undoQueues = new Map<string, Promise<void>>();

export function undoCreatedTask(db: SQLiteDatabase, taskId: string, removeTask: (id: string) => Promise<void>): Promise<void> {
  const previous = undoQueues.get(taskId) ?? Promise.resolve();
  const next = previous.then(async () => { if (await getTask(db, taskId)) await removeTask(taskId); });
  undoQueues.set(taskId, next);
  return next.finally(() => { if (undoQueues.get(taskId) === next) undoQueues.delete(taskId); });
}
