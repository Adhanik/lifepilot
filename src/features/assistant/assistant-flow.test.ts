import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleAssistantMessage } from './assistant-flow';
import type { Task } from '@/features/tasks/task-model';
import { groupTasks } from '@/features/tasks/task-utils';
test('tonight at 10 resolves exact local 10 PM', () => {
  const result = handleAssistantMessage('I have to go for walk tonight at 10', null, [], {}, new Date(2026, 10, 11, 21, 52))!;
  const action = actionOf(result);
  if (action.type === 'create_task') { assert.equal(new Date(action.task.dueAt!).getHours(), 22); assert.equal(action.task.title, 'Go for a walk'); }
});
test('short task phrases ask scheduling locally instead of gateway', () => {
  const result = handleAssistantMessage('PF transfer', null, [], {}, now)!;
  assert.equal(result.response.type, 'clarification');
  assert.equal(result.draft?.title, 'PF transfer');
});
test('scheduled ordinary task defaults reminder on like explicit reminder request', () => {
  const ordinary = actionOf(handleAssistantMessage('Call LIC tomorrow at 2 PM', null, [], {}, now)!);
  const explicit = actionOf(handleAssistantMessage('Remind me to call LIC tomorrow at 2 PM', null, [], {}, now)!);
  if (ordinary.type === 'create_task' && explicit.type === 'create_task') { assert.equal(ordinary.reminder?.offset, 'due'); assert.equal(explicit.reminder?.offset, 'due'); }
});
test('short task asks when to remind rather than inventing current time', () => {
  const result = handleAssistantMessage('Talk to Lic agent', null, [], {}, now)!;
  assert.equal(result.response.type, 'clarification');
  assert.equal(result.draft?.dueAt, null);
});

const now = new Date(2026, 10, 11, 10, 0);
function actionOf(result: ReturnType<typeof handleAssistantMessage>) { if (result?.response.type === 'proposal') return result.response.action; assert.fail('Expected confirmation proposal'); }

test('HSBC clarification completes a proposal with title and tomorrow noon', () => {
  let result = handleAssistantMessage('Remind me about HSBC card', null, [], {}, now)!;
  result = handleAssistantMessage('Tomorrow', result.draft, [], {}, now)!;
  result = handleAssistantMessage('Tomorrow 12pm', result.draft, [], {}, now)!;
  const action = actionOf(result);
  if (action.type === 'create_task') { assert.equal(action.task.title, 'HSBC card'); assert.equal(new Date(action.task.dueAt!).getHours(), 12); }
});
test('walk tomorrow then 6am produces proposal with existing title', () => {
  let result = handleAssistantMessage('Need to go on walk tomorrow', null, [], {}, now)!;
  result = handleAssistantMessage('6am', result.draft, [], {}, now)!;
  const action = actionOf(result);
  if (action.type === 'create_task') assert.equal(action.task.title, 'Go for a walk');
});
test('health insurance context is retained by renew clarification', () => {
  let result = handleAssistantMessage('Remind me about health insurance', null, [], {}, now)!;
  result = handleAssistantMessage('Tomorrow', result.draft, [], {}, now)!;
  result = handleAssistantMessage('I need to renew it at 2 PM', result.draft, [], {}, now)!;
  const action = actionOf(result);
  if (action.type === 'create_task') assert.equal(action.task.title, 'Health insurance');
});
test('saved future task is in upcoming and unscheduled task in no deadline', () => {
  const base: Task = { id: '1', title: 'Test', description: null, category: null, priority: 'none', status: 'active', dueAt: new Date(now.getTime() + 86400000).toISOString(), dueHasTime: true, createdAt: now.toISOString(), updatedAt: now.toISOString(), completedAt: null, deletedAt: null, revision: 1 };
  assert.ok(groupTasks([base]).upcoming.some((task) => task.id === '1'));
test('older walk proposal retains its own data when confirmed after a newer task', () => {
  const walk = handleAssistantMessage('I have to go for walk in afternoon at 2pm', null, [], {}, now)!;
  const supplement = handleAssistantMessage('I have to eat supplement tomorrow at 2pm', null, [], {}, now)!;
  const walkAction = actionOf(walk);
  const supplementAction = actionOf(supplement);
  if (walkAction.type !== 'create_task' || supplementAction.type !== 'create_task') assert.fail('Expected create actions');
  assert.equal(walkAction.task.title, 'Go for a walk');
  assert.equal(supplementAction.task.title, 'Eat supplement');
  assert.equal(new Date(walkAction.task.dueAt!).getHours(), 14);
  assert.equal(new Date(supplementAction.task.dueAt!).getHours(), 14);
  assert.equal(new Date(supplementAction.task.dueAt!).getDate() - new Date(walkAction.task.dueAt!).getDate(), 1);
});

  assert.ok(groupTasks([{ ...base, dueAt: null, dueHasTime: false }]).unscheduled.some((task) => task.id === '1'));
});
