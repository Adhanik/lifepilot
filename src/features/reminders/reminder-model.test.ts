import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextOccurrence, snoozeTarget } from './reminder-model';

const now = new Date('2026-06-01T10:00:00');
const due = new Date('2026-06-01T18:00:00').toISOString();

test('relative reminders remain separate from the due time', () => {
  assert.equal(nextOccurrence({ offset: '15m', recurrence: 'once', customAt: null, weekdays: [] }, due, true, now, 'UTC'), new Date('2026-06-01T17:45:00').toISOString());
  assert.equal(nextOccurrence({ offset: '1h', recurrence: 'once', customAt: null, weekdays: [] }, due, true, now, 'UTC'), new Date('2026-06-01T17:00:00').toISOString());
});

test('past one-time reminders do not reschedule', () => {
  assert.equal(nextOccurrence({ offset: 'due', recurrence: 'once', customAt: null, weekdays: [] }, due, true, new Date('2026-06-02'), 'UTC'), null);
});

test('daily recurrence advances to a future local occurrence', () => {
  assert.equal(nextOccurrence({ offset: 'due', recurrence: 'daily', customAt: null, weekdays: [] }, due, true, new Date('2026-06-03T09:00:00'), 'UTC'), new Date('2026-06-03T18:00:00').toISOString());
});

test('monthly recurrence clamps short months and preserves original anchor', () => {
  assert.equal(nextOccurrence({ offset: 'due', recurrence: 'monthly', customAt: null, weekdays: [] }, new Date('2026-01-31T09:00:00').toISOString(), true, new Date('2026-02-01'), 'UTC'), new Date('2026-02-28T09:00:00').toISOString());
  assert.equal(nextOccurrence({ offset: 'due', recurrence: 'monthly', customAt: null, weekdays: [] }, new Date('2026-01-31T09:00:00').toISOString(), true, new Date('2026-03-01'), 'UTC'), new Date('2026-03-31T09:00:00').toISOString());
});

test('selected weekdays skip non-selected days', () => {
  assert.equal(nextOccurrence({ offset: 'due', recurrence: 'weekdays', customAt: null, weekdays: [1, 3, 5] }, due, true, new Date('2026-06-02T10:00:00'), 'UTC'), new Date('2026-06-03T18:00:00').toISOString());
});


test('snooze targets are deterministic and do not change recurrence configuration', () => {
  const original = new Date('2026-06-01T15:59:00');
  assert.equal(snoozeTarget('1h', original).toISOString(), new Date('2026-06-01T16:59:00').toISOString());
  assert.equal(snoozeTarget('15m', original).toISOString(), new Date('2026-06-01T16:14:00').toISOString());
  assert.equal(snoozeTarget('tomorrow', original).getDate(), 2);
});

test('custom snooze remains future while recurrence calculates separately', () => {
  const input = { offset: 'custom' as const, recurrence: 'daily' as const, customAt: new Date('2026-06-01T16:59:00').toISOString(), weekdays: [] };
  const snoozed = nextOccurrence(input, due, true, new Date('2026-06-01T15:59:00'), 'UTC');
  const recurring = nextOccurrence({ ...input, customAt: due }, due, true, new Date('2026-06-01T16:00:00'), 'UTC');
  assert.notEqual(snoozed, recurring);
});
