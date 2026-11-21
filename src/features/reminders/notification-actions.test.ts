import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialNotificationContent, parseActionableNotificationIdentity, reminderNotificationActions, reminderNotificationCategory } from './notification-actions';

const identity = { taskId: 'task-1', reminderId: 'reminder-1', occurrenceKey: '2026-11-14T09:00:00.000Z', policyGeneration: 2 };

test('Done, Snooze, and Still pending all open LifePilot for reliable processing', () => {
  assert.equal(reminderNotificationCategory.includes(':'), false);
  assert.deepEqual(reminderNotificationActions.map((action) => [action.identifier, action.buttonTitle, action.options.opensAppToForeground]), [
    ['done', 'Done', true], ['snooze15', 'Snooze', true], ['stillPending', 'Still pending', true],
  ]);
});

test('actionable identity preserves the exact task, occurrence, and policy generation', () => {
  assert.deepEqual(parseActionableNotificationIdentity(identity), identity);
});

test('scheduler emits the exact canonical occurrence identity used by response validation', () => {
  const content = initialNotificationContent(identity.taskId, identity.reminderId, identity.occurrenceKey, identity.policyGeneration, identity.occurrenceKey);
  assert.deepEqual(parseActionableNotificationIdentity(content.data), content.data);
  assert.equal(content.categoryIdentifier, reminderNotificationCategory);
  assert.throws(() => initialNotificationContent(identity.taskId, identity.reminderId, null as unknown as string, 1, identity.occurrenceKey));
});


test('physical null occurrence payload is rejected rather than completing a task', () => {
  assert.equal(parseActionableNotificationIdentity({ taskId: 'task-1', reminderId: 'r-1794766969598-w1odog5f0hb', occurrenceKey: null, policyGeneration: 1, followupKind: 'initial' }), null);
});


test('actionable identity rejects incomplete, stale-shaped, or malformed payloads', () => {
  for (const data of [
    null, {}, { ...identity, taskId: '' }, { ...identity, reminderId: 4 },
    { ...identity, occurrenceKey: 'tomorrow' }, { ...identity, occurrenceKey: '' },
    { ...identity, policyGeneration: 0 }, { ...identity, policyGeneration: 1.5 },
    { ...identity, policyGeneration: '2' }, { taskId: identity.taskId },
  ]) assert.equal(parseActionableNotificationIdentity(data), null);
});
