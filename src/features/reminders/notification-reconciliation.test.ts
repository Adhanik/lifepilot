import assert from 'node:assert/strict';
import { test } from 'node:test';
import { planLateCompletion } from './notification-reconciliation';
import type { Reminder } from './reminder-model';
import type { Task } from '@/features/tasks/task-model';

const future = new Date('2026-11-15T10:00:00Z');
const now = new Date('2026-11-14T10:00:00Z');
const task: Task = { id: 'task', title: 'Test', description: null, category: null, priority: 'none', status: 'active', dueAt: future.toISOString(), dueHasTime: true, createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1 };
const reminder: Reminder = { id: 'reminder', taskId: 'task', offset: 'due', customAt: null, recurrence: 'once', weekdays: [], timezone: 'UTC', nextAt: future.toISOString(), notificationId: null, status: 'unscheduled', snoozedUntil: null, createdAt: '', updatedAt: '' };
const requests = [{ identifier: 'old', reminderId: 'reminder' }, { identifier: 'late', reminderId: 'reminder' }, { identifier: 'other', reminderId: 'other' }];

test('late completion adopts one request and cancels stale requests without rescheduling', () => {
  assert.deepEqual(planLateCompletion({ ...reminder, status: 'scheduled', notificationId: 'late' }, task, requests, now), { cancel: ['old'], retainedId: 'late' });
});

test('unscheduled, completed, deleted, and expired reminders retain no requests', () => {
  for (const value of [reminder, { ...reminder, status: 'scheduled' as const, nextAt: now.toISOString() }]) {
    assert.deepEqual(planLateCompletion(value, task, requests, now), { cancel: ['old', 'late'], retainedId: null });
  }
  assert.deepEqual(planLateCompletion({ ...reminder, status: 'scheduled' }, { ...task, status: 'completed' }, requests, now), { cancel: ['old', 'late'], retainedId: null });
  assert.deepEqual(planLateCompletion({ ...reminder, status: 'scheduled' }, undefined, requests, now), { cancel: ['old', 'late'], retainedId: null });
});

test('missing reminder and unrelated requests are not changed', () => {
  assert.deepEqual(planLateCompletion(undefined, task, requests, now), { cancel: [], retainedId: null });
  assert.deepEqual(planLateCompletion(reminder, task, [requests[2]], now), { cancel: [], retainedId: null });
});
