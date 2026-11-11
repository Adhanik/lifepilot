import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveReminderIntent, parseTiming, PendingIntent } from './pending-intent';
const now = new Date('2026-11-10T10:00:00');

test('incomplete appointment continues with follow-up instead of task query', () => {
  const first = resolveReminderIntent('Remind me for appointment', null, now);
  assert.equal(first?.response.type, 'clarification');
  const second = resolveReminderIntent('Tomorrow at 12:30 PM', first!.intent, now);
  assert.equal(second?.response.type, 'proposal');
  if (second?.response.type === 'proposal' && second.response.action.type === 'create_task') assert.equal(second.response.action.task.title, 'appointment');
});
test('common abbreviations are parsed locally', () => {
  assert.equal(parseTiming('tom at 3pm', now)?.getHours(), 15);
  assert.equal(parseTiming('tmrw at 12.30pm', now)?.getHours(), 12);
  assert.equal(parseTiming('tmrw at 12.30pm', now)?.getMinutes(), 30);
});
test('next weekend requests both missing title and exact date without guessing', () => {
  const result = resolveReminderIntent('Remind me next weekend', null, now);
  assert.equal(result?.response.type, 'clarification');
  assert.ok(result?.response.message.includes('What is the reminder for'));
});
test('pending intent can be discarded by dropping it', () => { const pending: PendingIntent | null = null; assert.equal(resolveReminderIntent('What tasks tomorrow?', pending, now), null); });
