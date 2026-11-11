import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleAssistantMessage } from './assistant-flow';
import { groupTasks } from '@/features/tasks/task-utils';
import { Task } from '@/features/tasks/task-model';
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
  result = handleAssistantMessage('I need to renew it', result.draft, [], {}, now)!;
  const action = actionOf(result);
  if (action.type === 'create_task') assert.equal(action.task.title, 'Health insurance');
});
test('saved future task is in upcoming and unscheduled task in no deadline', () => {
  const base: Task = { id: '1', title: 'Test', description: null, category: null, priority: 'none', status: 'active', dueAt: new Date(now.getTime() + 86400000).toISOString(), dueHasTime: true, createdAt: now.toISOString(), updatedAt: now.toISOString(), completedAt: null, deletedAt: null, revision: 1 };
  assert.ok(groupTasks([base]).upcoming.some((task) => task.id === '1'));
  assert.ok(groupTasks([{ ...base, dueAt: null, dueHasTime: false }]).unscheduled.some((task) => task.id === '1'));
});
