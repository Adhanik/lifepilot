import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Task } from '@/features/tasks/task-model';
import { deterministicTaskAnswer } from './task-answers';
import { executeConfirmedAction } from './action-executor';
import type { AssistantAction } from './assistant-schema';

const now = new Date(2026, 10, 11, 10, 0);

function makeTask(id: string, title: string, dueAt: string | null = null, opts: Partial<Task> = {}): Task {
  return { id, title, description: null, category: null, priority: 'none', status: 'active', dueAt, dueHasTime: !!dueAt, createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1, ...opts };
}

test('tomorrow query lists only active tasks due tomorrow', () => {
  const tasks = [makeTask('a', 'Tomorrow task', new Date(2026, 10, 12, 9).toISOString()), makeTask('b', 'Later task', new Date(2026, 10, 20, 9).toISOString()), makeTask('c', 'Done tomorrow', new Date(2026, 10, 12, 9).toISOString(), { status: 'completed' })];
  const answer = deterministicTaskAnswer('What tasks do I have tomorrow?', tasks, {}, now)!;
  assert.ok(answer.includes('Tomorrow task'));
  assert.ok(!answer.includes('Later task') && !answer.includes('Done tomorrow'));
});

test('waiting, unscheduled, and this-week queries filter correctly', () => {
  const tasks = [makeTask('w', 'Blocked item', null, { status: 'waiting' }), makeTask('u', 'Someday item'), makeTask('s', 'Soon item', new Date(2026, 10, 14, 9).toISOString()), makeTask('f', 'Far item', new Date(2026, 11, 30, 9).toISOString())];
  assert.ok(deterministicTaskAnswer('Show my waiting tasks', tasks, {}, now)!.includes('Blocked item'));
  const unscheduled = deterministicTaskAnswer('List unscheduled tasks', tasks, {}, now)!;
  assert.ok(unscheduled.includes('Someday item') && !unscheduled.includes('Soon item'));
  const week = deterministicTaskAnswer('What tasks do I have this week?', tasks, {}, now)!;
  assert.ok(week.includes('Soon item') && !week.includes('Far item'));
});

function services(tasks: Task[]) {
  const calls: string[] = [];
  const saved: unknown[][] = [];
  let claimed = false;
  return {
    calls, saved,
    value: {
      tasks,
      saveTask: async (...args: unknown[]) => { saved.push(args); return { taskId: 'a', reminderScheduled: null as boolean | null }; },
      changeStatus: async (id: string, status: string) => { calls.push(`status:${id}:${status}`); },
      removeTask: async () => {},
      snooze: async () => {},
      claim: async () => { if (claimed) return false; claimed = true; return true; },
    },
  };
}

test('a repeated confirmation of set_status executes once', async () => {
  const { calls, value } = services([makeTask('a', 'Task A')]);
  const action: AssistantAction = { type: 'set_status', taskId: 'a', status: 'completed' };
  assert.equal((await executeConfirmedAction(action, value)).executed, true);
  assert.equal((await executeConfirmedAction(action, value)).executed, false);
  assert.deepEqual(calls, ['status:a:completed']);
});

test('confirming an action for a task deleted after the proposal fails without side effects', async () => {
  const { calls, saved, value } = services([]);
  await assert.rejects(() => executeConfirmedAction({ type: 'set_status', taskId: 'gone', status: 'completed' }, value), /changed since/);
  assert.deepEqual(calls, []);
  assert.equal(saved.length, 0);
});

test('update_task saves to the existing task id and never creates a new one', async () => {
  const task = makeTask('a', 'Task A');
  const { saved, value } = services([task]);
  await executeConfirmedAction({ type: 'update_task', taskId: 'a', task: { ...task, priority: 'high' }, reminder: null }, value);
  assert.equal(saved.length, 1);
  assert.equal(saved[0][1], 'a');
});
