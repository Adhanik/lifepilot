import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editingDueAt, reminderRequiresReschedule } from './task-utils';
import type { Task } from './task-model';

const previous: Task = { id: 't1', title: 'Task', description: null, category: null, priority: 'none', status: 'active', dueAt: '2026-11-15T10:00:00.000Z', dueHasTime: true, createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1 };
const reminder = { offset: 'due', customAt: null, recurrence: 'once', weekdays: [] };

test('due-time edits cancel and reschedule a due-relative reminder', () => {
  assert.equal(reminderRequiresReschedule(previous, { ...previous, dueAt: '2026-11-15T10:01:00.000Z' }, reminder, reminder), true);
});

test('due-time edits preserve a custom reminder time', () => {
  const custom = { ...reminder, offset: 'custom', customAt: '2026-11-15T09:00:00.000Z' };
  assert.equal(reminderRequiresReschedule(previous, { ...previous, dueAt: '2026-11-15T10:01:00.000Z' }, custom, custom), false);
});

test('reminder option edits still require rescheduling', () => {
  assert.equal(reminderRequiresReschedule(previous, previous, reminder, { ...reminder, offset: '15m' }), true);
  assert.equal(reminderRequiresReschedule(previous, previous, reminder, reminder), false);
  assert.equal(reminderRequiresReschedule(previous, previous, reminder, null), false);

test('recurring editor uses the next occurrence rather than the historical recurrence anchor', () => {
  const nextAt = '2026-11-20T09:20:00.000Z';
  assert.equal(editingDueAt(previous, { recurrence: 'daily', nextAt }), nextAt);
  assert.equal(editingDueAt(previous, { recurrence: 'once', nextAt }), previous.dueAt);
});

});
