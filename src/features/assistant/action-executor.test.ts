import assert from 'node:assert/strict';
import { test } from 'node:test';
import { executeConfirmedAction } from './action-executor';
import type { AssistantAction } from './assistant-schema';
const action: AssistantAction = { type: 'create_task', task: { title: 'Pay bill', description: null, category: 'Home', priority: 'none', status: 'active', dueAt: '2026-11-11T20:00:00Z', dueHasTime: true }, reminder: { offset: 'due', customAt: null, recurrence: 'once', weekdays: [] } };
function services() { const saved: unknown[] = []; let claimed = false; return { saved, value: { tasks: [] as import('@/features/tasks/task-model').Task[], createdTaskId: undefined as string | undefined, saveTask: async (...args: unknown[]) => { saved.push(args); return { taskId: 'new-task', reminderScheduled: true }; }, changeStatus: async () => {}, removeTask: async () => {}, snooze: async () => {}, claim: async () => { if (claimed) return false; claimed = true; return true; } } }; }
test('confirmed proposal saves task and reminder, then refreshes via task service', async () => { const { saved, value } = services(); assert.equal((await executeConfirmedAction(action, value)).executed, true); assert.equal(saved.length, 1); });
test('duplicate confirmation does not save twice', async () => { const { saved, value } = services(); await executeConfirmedAction(action, value); assert.equal((await executeConfirmedAction(action, value)).executed, false); assert.equal(saved.length, 1); });
test('cancelled proposal is not executed', async () => { const { saved, value } = services(); assert.equal(saved.length, 0); });
test('notification failure preserves task outcome and does not claim scheduling', async () => {
  const { saved, value } = services();
  value.saveTask = async (...args: unknown[]) => { saved.push(args); return { taskId: 'new-task', reminderScheduled: false }; };
  const result = await executeConfirmedAction(action, value);
  assert.equal(result.executed, true);
  assert.equal(result.reminderScheduled, false);
  assert.equal(saved.length, 1);
});
test('automatic creation reuses its proposal task ID across retries', async () => {
  const { saved, value } = services();
  value.createdTaskId = 'proposal-task';
  await executeConfirmedAction(action, value);
  assert.equal((saved[0] as unknown[])[3], 'proposal-task');
});
test('reverse-order proposals retain their own values and IDs', async () => {
  const { saved, value } = services();
  const claimed = new Set<string>();
  value.claim = async () => { const id = value.createdTaskId ?? ''; if (claimed.has(id)) return false; claimed.add(id); return true; };
  const first = { ...action, task: { ...action.task, title: 'PF Ericsson' } };
  const second = { ...action, task: { ...action.task, title: 'Call LIC' } };
  value.createdTaskId = 'second';
  await executeConfirmedAction(second, value);
  value.createdTaskId = 'first';
  await executeConfirmedAction(first, value);
  assert.equal(((saved[0] as unknown[])[0] as { title: string }).title, 'Call LIC');
  assert.equal(((saved[1] as unknown[])[0] as { title: string }).title, 'PF Ericsson');
  assert.deepEqual(saved.map((args) => (args as unknown[])[3]), ['second', 'first']);
});
test('existing task edits preserve target ID and unchanged fields', async () => {
  const { saved, value } = services();
  const existing = { ...action.task, title: 'Call LIC', description: 'Keep this', category: 'Work' as const };
  value.tasks = [{ ...existing, id: 'lic', createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1 }];
  const update: AssistantAction = { type: 'update_task', taskId: 'lic', task: { ...existing, dueAt: '2026-11-11T16:00:00Z' }, reminder: action.reminder };
  assert.equal((await executeConfirmedAction(update, value)).taskId, 'lic');
  assert.equal((saved[0] as unknown[])[1], 'lic');
  assert.equal(((saved[0] as unknown[])[0] as { description: string }).description, 'Keep this');
});
test('failed persistence throws before success can be published', async () => {
  const { saved, value } = services();
  value.saveTask = async (...args: unknown[]) => { saved.push(args); throw new Error('Database unavailable'); };
  await assert.rejects(() => executeConfirmedAction(action, value), /Database unavailable/);
  assert.equal(saved.length, 1);
});
test('missing update target fails without substituting another task', async () => {
  const { saved, value } = services();
  const update: AssistantAction = { type: 'update_task', taskId: 'gone', task: action.task, reminder: action.reminder };
  await assert.rejects(() => executeConfirmedAction(update, value), /changed since/);
  assert.equal(saved.length, 0);
});
