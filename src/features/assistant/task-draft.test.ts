import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveTaskDraft, TaskDraft } from './task-draft';
const now = new Date(2026, 10, 11, 10, 0);

test('walk tomorrow then At 6 am completes a persistable proposal', () => {
  const first = resolveTaskDraft('Need to go on walk tomorrow', null, now)!;
  const second = resolveTaskDraft('At 6 am', first.draft, now)!;
  assert.equal(second.response.type, 'proposal');
  if (second.response.type === 'proposal' && second.response.action.type === 'create_task') assert.equal(new Date(second.response.action.task.dueAt!).getHours(), 6);
});
test('coming Tuesday then Probably at 6 pm resolves local date and time', () => {
  const first = resolveTaskDraft('Need to purchase sweets coming tue', null, now)!;
  const second = resolveTaskDraft('Probably at 6 pm', first.draft, now)!;
  if (second.response.type === 'proposal' && second.response.action.type === 'create_task') { const date = new Date(second.response.action.task.dueAt!); assert.equal(date.getDay(), 2); assert.equal(date.getHours(), 18); }
  else assert.fail('Expected proposal');
});
test('next week, time, then Sunday creates a proposal instead of Got it', () => {
  const first = resolveTaskDraft('Need to go for bike ride next week', null, now)!;
  const second = resolveTaskDraft('4pm', first.draft, now)!;
  const third = resolveTaskDraft('Sun', second.draft, now)!;
  if (third.response.type === 'proposal' && third.response.action.type === 'create_task') assert.equal(new Date(third.response.action.task.dueAt!).getDay(), 0);
  else assert.fail('Expected proposal');
});
test('unscheduled task has no due date or reminder', () => {
  const result = resolveTaskDraft('I need to buy a helmet', null, now)!;
  if (result.response.type === 'proposal' && result.response.action.type === 'create_task') { assert.equal(result.response.action.task.dueAt, null); assert.equal(result.response.action.reminder, null); }
  else assert.fail('Expected proposal');
});
test('draft can be restored between clarification turns', () => {
  const first = resolveTaskDraft('Need to go on walk tomorrow', null, now)!;
  const restored: TaskDraft = JSON.parse(JSON.stringify(first.draft));
  const second = resolveTaskDraft('At 6 am', restored, now)!;
  assert.equal(second.response.type, 'proposal');
});
