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


test('new appointment wording starts an intent without stale details', () => {
  const result = resolveReminderIntent('Remind for a appointment', null, now);
  assert.equal(result?.response.type, 'clarification');
  assert.equal(result?.intent?.dueAt, null);
});
test('first person walk intention proposes exact tomorrow time', () => {
  const result = resolveReminderIntent('I have to go on walk at 2 pm tomorrow', null, now);
  assert.equal(result?.response.type, 'proposal');
});
test('flexible next week preference proposes a concrete Tuesday 9 AM slot', () => {
  const first = resolveReminderIntent('Remind me next weekend', null, now);
  const second = resolveReminderIntent('For blood checkup, any day in next week, preferably in morning after 8', first!.intent, now);
  assert.equal(second?.response.type, 'proposal');
  if (second?.response.type === 'proposal' && second.response.action.type === 'create_task') {
    assert.equal(second.response.action.task.title, 'blood checkup');
    assert.equal(new Date(second.response.action.task.dueAt!).getHours(), 9);
  }

test('independent walk replaces unfinished blood-checkup intent', () => {
  const previous = resolveReminderIntent('Remind me next weekend', null, now)!.intent;
  const result = resolveReminderIntent('Have to go on walk at 2 pm tomorrow', previous, now);
  if (result?.response.type === 'proposal' && result.response.action.type === 'create_task') {
    assert.equal(result.response.action.task.title, 'Go for a walk');
    assert.notEqual(result.response.action.task.title, 'blood checkup');
  } else assert.fail('Expected proposal');
});
test('day-only intention asks for time instead of inventing 9 AM', () => {
  const result = resolveReminderIntent('Have to go for blood checkup tomorrow', null, now);
  assert.equal(result?.response.type, 'clarification');
  assert.equal(result?.intent?.timeProvenance, 'missing');
  assert.equal(result?.intent?.dueAt, null);
});
test('flexible next-week request labels a suggested timestamp', () => {
  const result = resolveReminderIntent('Remind for blood checkup next week', null, now);
  assert.equal(result?.response.type, 'proposal');
  if (result?.response.type === 'proposal') assert.ok(result.response.message.startsWith('Task: blood checkup\nSuggested time:'));
});
test('pending day survives restoration and combines with follow-up time', () => {
  const first = resolveReminderIntent('Have to go for blood checkup tomorrow', null, now);
  const restored: PendingIntent | null = JSON.parse(JSON.stringify(first!.intent));
  const second = resolveReminderIntent('at 3pm', restored, now);
  if (second?.response.type === 'proposal' && second.response.action.type === 'create_task') assert.equal(new Date(second.response.action.task.dueAt!).getHours(), 15);
  else assert.fail('Expected proposal');
});

});
