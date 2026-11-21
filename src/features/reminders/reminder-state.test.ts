import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reminderStatus } from './reminder-state';
import { notificationRoute } from './notification-routing';
import type { Reminder } from './reminder-model';
const reminder: Reminder = { id: 'r1', taskId: 't1', offset: 'due', customAt: null, recurrence: 'once', weekdays: [], timezone: 'UTC', nextAt: null, notificationId: null, status: 'unscheduled', snoozedUntil: null, createdAt: '', updatedAt: '' };

test('expired one-time reminder does not imply permission denial', () => { assert.ok(reminderStatus(reminder, true).includes('expired')); });
test('permission warning requires actual permission denial', () => { assert.ok(reminderStatus(reminder, false).includes('Notifications are disabled')); });
test('snooze state remains separate from recurrence', () => { const result = reminderStatus({ ...reminder, recurrence: 'daily', nextAt: '2099-01-01T10:00:00Z', notificationId: 'native-1', snoozedUntil: '2099-01-01T10:00:00Z' }, true); assert.ok(result.startsWith('Snoozed until')); });
test('notification taps route to tasks while actions do not', () => {
  assert.deepEqual(notificationRoute('t1', 'default'), { type: 'open_task', taskId: 't1' });
  assert.deepEqual(notificationRoute('t1', 'snooze15'), { type: 'snooze', taskId: 't1', option: '15m' });
  assert.deepEqual(notificationRoute('t1', 'done'), { type: 'done', taskId: 't1' });
  assert.deepEqual(notificationRoute('t1', 'stillPending'), { type: 'still_pending', taskId: 't1' });
  assert.equal(notificationRoute(undefined, 'default'), null);
});
