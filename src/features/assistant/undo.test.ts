import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SQLiteDatabase } from 'expo-sqlite';
import { undoCreatedTask } from './undo';

function database() {
  const tasks: { id: string; deleted_at: string | null }[] = [{ id: 'created', deleted_at: null }, { id: 'other', deleted_at: null }];
  const db = { getFirstAsync: async (_query: string, id: string) => tasks.find((task) => task.id === id && !task.deleted_at) ?? null } as unknown as SQLiteDatabase;
  const removed: string[] = [];
  const remove = async (id: string) => { removed.push(id); const task = tasks.find((item) => item.id === id); if (task) task.deleted_at = new Date().toISOString(); };
  return { db, removed, remove };
}
test('undo targets only the created task and repeated calls are no-ops', async () => {
  const { db, removed, remove } = database();
  await Promise.all([undoCreatedTask(db, 'created', remove), undoCreatedTask(db, 'created', remove)]);
  await undoCreatedTask(db, 'created', remove);
  assert.deepEqual(removed, ['created']);
});
test('undo never removes a different task', async () => {
  const { db, removed, remove } = database();
  await undoCreatedTask(db, 'unrelated-id', remove);
  assert.deepEqual(removed, []);
});
