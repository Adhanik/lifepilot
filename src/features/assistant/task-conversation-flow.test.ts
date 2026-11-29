import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';
import { resolveTaskEdit } from './task-edit';
import { handleAssistantMessage } from './assistant-flow';

const now = new Date(2026, 10, 11, 10, 0);

function makeTask(id: string, title: string, dueAt: string | null = null, opts: Partial<Task> = {}): Task {
  return { id, title, description: null, category: null, priority: 'none', status: 'active', dueAt, dueHasTime: !!dueAt, createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1, ...opts };
}
function makeReminder(taskId: string, opts: Partial<Reminder> = {}): Reminder {
  return { id: `r-${taskId}`, taskId, offset: 'due', customAt: null, recurrence: 'once', weekdays: [], timezone: 'UTC', nextAt: null, notificationId: 'n', status: 'scheduled', snoozedUntil: null, createdAt: '', updatedAt: '', ...opts };
}

test('multiple matches list every candidate and return no action', () => {
  const tasks = [makeTask('a', 'Call LIC agent', new Date(2026, 10, 12).toISOString()), makeTask('b', 'Call LIC branch', new Date(2026, 10, 15).toISOString())];
  for (const text of ['Complete call LIC', 'Set call LIC priority to high', 'Rename call LIC to Call insurer', 'Cancel my call LIC reminder']) {
    const response = resolveTaskEdit(text, tasks, {}, now)!;
    assert.equal(response.type, 'clarification', text);
    assert.ok(response.message.includes('Call LIC agent') && response.message.includes('Call LIC branch'), text);
    assert.ok(response.message.includes('Nothing was changed'), text);
  }
});

test('the exact title in a follow-up message resolves the ambiguity to one task', () => {
  const tasks = [makeTask('a', 'Call LIC agent'), makeTask('b', 'Call LIC branch')];
  assert.equal(resolveTaskEdit('Complete call LIC', tasks, {}, now)!.type, 'clarification');
  const second = resolveTaskEdit('Complete call LIC branch', tasks, {}, now)!;
  assert.equal(second.type, 'proposal');
  if (second.type === 'proposal') assert.deepEqual(second.action, { type: 'set_status', taskId: 'b', status: 'completed' });
});

test('missing, completed, and deleted targets produce a not-found clarification, never an action', () => {
  const tasks = [makeTask('done', 'Gym session', null, { status: 'completed' }), makeTask('gone', 'Dentist visit', null, { deletedAt: '2026-11-01T00:00:00.000Z' })];
  for (const text of ['Complete gym session', 'Complete dentist visit', 'Complete tax filing']) {
    const response = resolveTaskEdit(text, tasks, {}, now)!;
    assert.equal(response.type, 'clarification', text);
    assert.ok(response.message.includes('could not find'), text);
  }
});

test('edit and completion messages never produce create_task through the assistant flow', () => {
  const tasks = [makeTask('lic', 'Call LIC', new Date(2026, 10, 12, 14).toISOString()), makeTask('bill', 'Pay electricity bill')];
  const reminders = { lic: makeReminder('lic') };
  for (const text of ['Complete call LIC', 'Move my LIC reminder to 4 PM', 'Rename pay electricity bill to Pay water bill', 'Set pay electricity bill priority to high', 'Cancel my LIC reminder', 'Mark call LIC as waiting']) {
    const result = handleAssistantMessage(text, null, tasks, reminders, now);
    assert.ok(result, text);
    assert.equal(result.draft, null, text);
    if (result.response.type === 'proposal') assert.notEqual(result.response.action.type, 'create_task', text);
  }
});

test('rescheduling updates the same task and keeps reminder settings', () => {
  const tasks = [makeTask('lic', 'Call LIC', new Date(2026, 10, 12, 14).toISOString())];
  const reminder = makeReminder('lic', { offset: '1h' });
  const response = resolveTaskEdit('Move my LIC reminder to tomorrow at 4 PM', tasks, { lic: reminder }, now)!;
  assert.equal(response.type, 'proposal');
  if (response.type !== 'proposal' || response.action.type !== 'update_task') return;
  assert.equal(response.action.taskId, 'lic');
  assert.equal(new Date(response.action.task.dueAt!).getHours(), 16);
  assert.equal(response.action.reminder?.offset, '1h');
  assert.equal(response.action.reminder?.recurrence, 'once');
});
