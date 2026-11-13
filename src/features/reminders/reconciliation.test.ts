import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planReconciliation } from './reconciliation';
import type { Reminder } from './reminder-model';
import type { Task } from '@/features/tasks/task-model';

const now = new Date(2026, 10, 11, 10);
const future = new Date(2026, 10, 12, 14).toISOString();
function task(status: Task['status'] = 'active'): Task { return { id: 'task', title: 'Test2', description: null, category: null, priority: 'none', status, dueAt: future, dueHasTime: true, createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1 }; }
function reminder(id = 'reminder'): Reminder { return { id, taskId: 'task', offset: 'due', customAt: null, recurrence: 'once', weekdays: [], timezone: 'UTC', nextAt: future, notificationId: 'current', status: 'scheduled', snoozedUntil: null, createdAt: '', updatedAt: '' }; }
const unrelated = { identifier: 'unrelated', taskId: 'other', reminderId: 'other-reminder' };

test('restart reconciliation preserves a valid pending request and does not duplicate it', () => {
  const plan = planReconciliation([reminder()], [task()], [{ identifier: 'current', taskId: 'task', reminderId: 'reminder' }], [], now, 'UTC');
  assert.deepEqual(plan, { cancelPending: [], dismissDelivered: [], reschedule: [] });
  assert.deepEqual(planReconciliation([reminder()], [task()], [{ identifier: 'current', taskId: 'task', reminderId: 'reminder' }], [], now, 'UTC'), plan);
});

test('completion and deletion cancel only affected pending and delivered requests', () => {
  const requests = [{ identifier: 'old', taskId: 'task', reminderId: 'reminder' }, unrelated];
  for (const tasks of [[task('completed')], []]) {
    const plan = planReconciliation([reminder()], tasks, requests, requests, now, 'UTC');
    assert.deepEqual(plan.cancelPending, ['old']);
    assert.deepEqual(plan.dismissDelivered, ['old']);
    assert.deepEqual(plan.reschedule, tasks.length ? ['reminder'] : []);
  }
});

test('orphan and superseded IDs are removed without touching unrelated tasks', () => {
  const plan = planReconciliation([reminder()], [task()], [{ identifier: 'orphan', taskId: 'task', reminderId: 'missing' }, { identifier: 'old', taskId: 'task', reminderId: 'reminder' }, unrelated], [], now, 'UTC');
  assert.deepEqual(plan.cancelPending, ['orphan']);
  assert.deepEqual(plan.reschedule, ['reminder']);
});

test('expired and missing native reminders are rescheduled deterministically', () => {
  const expired = { ...reminder(), nextAt: new Date(2026, 10, 10).toISOString() };
  assert.deepEqual(planReconciliation([expired], [task()], [], [], now, 'UTC').reschedule, ['reminder']);
  assert.deepEqual(planReconciliation([reminder()], [task()], [], [], now, 'UTC').reschedule, ['reminder']);
});
