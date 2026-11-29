import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleAssistantMessage } from './assistant-flow';
import { resolveTaskEdit } from './task-edit';
import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';
const now = new Date(2026, 10, 29, 12);
const task: Task = { id: 't', title: 'Take grocery', dueAt: now.toISOString(), dueHasTime: true, description: null, category: null, priority: 'none', status: 'active', createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1 };
test('physical completion phrases retain identity and require confirmation', () => {
  for (const text of ['Make my Take grocery task as completed.', 'Finish my Take grocery task', 'Mark Take grocery done']) {
    const result = handleAssistantMessage(text, null, [task], {}, now);
    assert.equal(result?.response.type, 'proposal');
    if (result?.response.type === 'proposal') assert.deepEqual(result.response.action, { type: 'set_status', taskId: 't', status: 'completed' });
  }
});
test('rescheduling preserves temporal text embedded in task title', () => {
  const title = 'Call John in 2 days';
  const result = resolveTaskEdit('Move my Call John in 2 days task to tomorrow at 5 PM.', [{ ...task, title }], {}, now);
  assert.equal(result?.type, 'proposal');
  if (result?.type === 'proposal' && result.action.type === 'update_task') {
    assert.equal(result.action.task.title, title);
    assert.equal(result.action.taskId, 't');
    assert.equal(new Date(result.action.task.dueAt!).getDate(), 30);
    assert.equal(new Date(result.action.task.dueAt!).getHours(), 17);
  } else assert.fail('Expected update');
});
test('read queries and unresolved edits never become creation drafts', () => {
  for (const text of ['What tasks do I have today?', 'Show my tasks tomorrow', 'Move unknown task to tomorrow', 'Make unknown task as completed']) {
    const result = handleAssistantMessage(text, null, [task], {}, now)!;
    assert.equal(result.draft, null);
    assert.notEqual(result.response.type, 'proposal');
  }
});
test('recurring completion freezes today identity and rejects missing, old and future identities', () => {
  const reminder = { id: 'r', taskId: 't', recurrence: 'daily', occurrenceKey: now.toISOString() } as Reminder;
  const result = resolveTaskEdit('Complete Take grocery', [task], { t: reminder }, now);
  assert.equal(result?.type, 'proposal');
  if (result?.type === 'proposal' && result.action.type === 'set_status') assert.equal(result.action.occurrenceKey, now.toISOString());
  for (const key of [undefined, 'bad', new Date(2026, 10, 28).toISOString(), new Date(2026, 10, 30).toISOString()]) {
    assert.equal(resolveTaskEdit('Complete Take grocery', [task], { t: { ...reminder, occurrenceKey: key } }, now)?.type, 'clarification');
  }
  assert.equal(resolveTaskEdit('Complete Take grocery yesterday', [task], { t: reminder }, now)?.type, 'clarification');
});
