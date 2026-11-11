import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localTaskProposal } from './local-proposal';
import { deterministicTaskAnswer } from './task-answers';

test('common natural-language reminder creates a proposal, not a task', () => {
  const result = localTaskProposal('Remind me to pay my electricity bill tomorrow at 3 PM.', new Date('2026-11-10T10:00:00'));
  assert.equal(result?.type, 'proposal');
  if (result?.type === 'proposal') {
    assert.equal(result.action.type, 'create_task');
    if (result.action.type === 'create_task') { assert.equal(result.action.task.title, 'Pay my electricity bill'); assert.equal(result.action.reminder?.offset, 'due'); assert.equal(result.action.reminder?.recurrence, 'once'); }
  }
});
test('ambiguous dates ask for clarification', () => { assert.equal(localTaskProposal('Remind me to call the bank next weekend')?.type, 'clarification'); });
test('daily reminder proposal uses recurrence engine configuration', () => {
  const result = localTaskProposal('Remind me to take vitamins tomorrow at 9 AM every morning');
  if (result?.type === 'proposal' && result.action.type === 'create_task') assert.equal(result.action.reminder?.recurrence, 'daily');
});
test('today answers use actual stored tasks', () => {
  const task = { id: '1', title: 'Dentist', description: null, category: null, priority: 'high' as const, status: 'active' as const, dueAt: new Date().toISOString(), dueHasTime: true, createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1 };
  const answer = deterministicTaskAnswer('What tasks do I have today?', [task], {});
  assert.ok(answer?.includes('Dentist'));
});
