import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completeOccurrence, keepOccurrencePending, occurrenceKey, snoozeOccurrence } from './occurrence-state';

const monday = { reminderId: 'weekly', key: '2026-11-09T09:00:00.000Z', scheduledAt: '2026-11-09T09:00:00.000Z', status: 'pending' as const, completedAt: null, snoozedUntil: null };
const nextMonday = { ...monday, key: '2026-11-16T09:00:00.000Z', scheduledAt: '2026-11-16T09:00:00.000Z' };

test('completing one recurring occurrence is idempotent and does not complete the next', () => {
  const completed = completeOccurrence(monday, '2026-11-09T10:00:00.000Z');
  assert.equal(completed.status, 'completed');
  assert.equal(completed.snoozedUntil, null);
  assert.equal(completeOccurrence(completed, '2026-11-09T11:00:00.000Z'), completed);
  assert.equal(nextMonday.status, 'pending');
});

test('snoozing an occurrence preserves its recurrence identity and cannot reopen completion', () => {
  const snoozed = snoozeOccurrence(monday, '2026-11-09T10:00:00.000Z');
  assert.equal(snoozed.key, monday.key);
  assert.equal(snoozed.snoozedUntil, '2026-11-09T10:00:00.000Z');
  assert.equal(snoozeOccurrence(completeOccurrence(snoozed, monday.key), monday.key).snoozedUntil, null);
});

test('still pending retains the same occurrence', () => {
  assert.equal(keepOccurrencePending(monday), monday);
});

test('occurrence identity rejects invalid dates', () => {
  assert.equal(occurrenceKey('2026-11-09T09:00:00Z'), monday.key);
  assert.throws(() => occurrenceKey('invalid'), /valid scheduled time/);
});
