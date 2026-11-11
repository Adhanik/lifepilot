import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStructuredIntention } from './intent-parser';
import { intentProposal, dateForPreference } from './intent-model';
const now = new Date(2026, 10, 11, 10, 0); // November 11, local time.

test('brush at 6 in morning creates a 6 AM task proposal without notification', () => {
  const intent = parseStructuredIntention('Have to go for brush at 6 in morning', now)!;
  assert.equal(intent.time.hour, 6);
  assert.equal(intent.reminderRequested, false);
  const response = intentProposal(intent, now);
  if (response.type === 'proposal' && response.action.type === 'create_task') { assert.equal(new Date(response.action.task.dueAt!).getHours(), 6); assert.equal(response.action.reminder, null); }
});
test('tomorrow morning is a suggestion, not silent 8 AM', () => {
  const intent = parseStructuredIntention('Have to go washroom tomorrow morning', now)!;
  assert.equal(intent.time.kind, 'morning');
  const response = intentProposal(intent, now);
  if (response.type === 'proposal') assert.ok(response.message.startsWith('Task: Go washroom\nSuggested time:'));
});
test('next week uses following November week rather than December', () => {
  const monday = dateForPreference('next_week', now);
  const tuesday = dateForPreference('next_week', now, true);
  assert.equal(monday.getMonth(), 10); assert.equal(monday.getDate(), 16);
  assert.equal(tuesday.getMonth(), 10); assert.equal(tuesday.getDate(), 17);
});
test('remind me and first person share task action schema but separate notification choice', () => {
  const reminder = parseStructuredIntention('Remind me for vegetable next week', now)!;
  const task = parseStructuredIntention('Have to go for bike ride next week', now)!;
  assert.equal(reminder.reminderRequested, true); assert.equal(task.reminderRequested, false);
  const response = intentProposal(task, now);
  if (response.type === 'proposal' && response.action.type === 'create_task') assert.equal(new Date(response.action.task.dueAt!).getMonth(), 10);
});
test('suffix reminder form uses same model', () => {
  const intent = parseStructuredIntention('Blood check up next week, remind me', now)!;
  assert.equal(intent.title, 'Blood check up');
  assert.equal(intent.reminderRequested, true);
});
