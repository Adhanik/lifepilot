import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Task } from '@/features/tasks/task-model';
import { resolveTaskEdit } from './task-edit';

const task: Task = { id: 'lic', title: 'Call LIC', description: 'Policy 123', category: 'Personal', priority: 'high', status: 'active', dueAt: new Date(2026, 10, 12, 14).toISOString(), dueHasTime: true, createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1 };
const reminder = { id: 'r', taskId: 'lic', offset: 'due' as const, customAt: null, recurrence: 'once' as const, weekdays: [], timezone: 'UTC', nextAt: task.dueAt, notificationId: 'n', status: 'scheduled' as const, snoozedUntil: null, createdAt: '', updatedAt: '' };
const now = new Date(2026, 10, 11, 10);
test('rescheduling an existing task retains ID, unrelated fields, and reminder', () => {
  const response = resolveTaskEdit('Move my LIC reminder to 4 PM', [task], { lic: reminder }, now)!;
  if (response.type !== 'proposal' || response.action.type !== 'update_task') assert.fail('Expected update');
  assert.equal(response.action.taskId, 'lic');
  assert.equal(new Date(response.action.task.dueAt!).getHours(), 16);
  assert.equal(response.action.task.description, 'Policy 123');
  assert.equal(response.action.reminder?.offset, 'due');
});
test('renaming preserves unrelated fields and ambiguous matches require clarification', () => {
  const response = resolveTaskEdit('Rename my insurance reminder to Call insurance agent', [{ ...task, title: 'Insurance reminder' }], { lic: reminder }, now)!;
  if (response.type !== 'proposal' || response.action.type !== 'update_task') assert.fail('Expected update');
  assert.equal(response.action.task.title, 'Call insurance agent');
  assert.equal(response.action.task.priority, 'high');
  assert.equal(resolveTaskEdit('Move my LIC reminder to 4 PM', [task, { ...task, id: 'lic2' }], { lic: reminder }, now)?.type, 'clarification');
});
test('cancelling a reminder retains the task', () => {
  const response = resolveTaskEdit('Cancel my LIC reminder', [task], { lic: reminder }, now)!;
  if (response.type !== 'proposal') assert.fail('Expected proposal');
  assert.deepEqual(response.action, { type: 'cancel_reminder', taskId: 'lic' });
});
test('unsupported reminder offset and recurring occurrence edits are explicit', () => {
  assert.equal(resolveTaskEdit('Remind me 30 minutes earlier instead', [task], { lic: reminder }, now)?.type, 'clarification');
  const recurring = { ...reminder, recurrence: 'weekly' as const };
  assert.equal(resolveTaskEdit('Move my LIC reminder to Saturday at 4 PM', [task], { lic: recurring }, now)?.type, 'clarification');
});
