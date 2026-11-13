import assert from 'node:assert/strict';
import { test } from 'node:test';
import { combineReminderDateTime, isReminderDraftValid, reminderDraftValidation } from './draft-validation';

const now = new Date(2026, 10, 13, 10, 0);
test('Take bike on Saturday 14 November 2026 at 6 AM is valid in local time', () => {
  const dueAt = combineReminderDateTime(new Date(2026, 10, 14, 12), new Date(2026, 10, 13, 6))!;
  assert.equal(dueAt.getFullYear(), 2026);
  assert.equal(dueAt.getMonth(), 10);
  assert.equal(dueAt.getDate(), 14);
  assert.equal(dueAt.getHours(), 6);
  assert.equal(reminderDraftValidation('Take bike', dueAt, true, true, now), null);
  assert.equal(isReminderDraftValid('Take bike', dueAt, true, now), true);
});

test('missing fields and past timestamps have specific inline explanations', () => {
  assert.equal(reminderDraftValidation('', null, false, false, now), 'Enter a task title.');
  assert.equal(reminderDraftValidation('Take bike', null, false, false, now), 'Choose a reminder date.');
  assert.equal(reminderDraftValidation('Take bike', null, true, false, now), 'Choose a reminder time.');
  const past = combineReminderDateTime(new Date(2026, 10, 14), new Date(2026, 10, 13, 6))!;
  assert.equal(reminderDraftValidation('Take bike', past, true, true, new Date(2026, 10, 14, 7)), 'Choose a future date and time.');
});

test('invalid dates cannot enable creation', () => {
  assert.equal(reminderDraftValidation('Take bike', new Date('invalid'), true, true, now), 'Choose a valid date and time.');
});
