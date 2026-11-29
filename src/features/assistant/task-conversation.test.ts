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
function proposalOf(message: string, tasks: Task[], reminders: Record<string, Reminder> = {}) {
  const response = resolveTaskEdit(message, tasks, reminders, now);
  if (response?.type !== 'proposal') assert.fail(`Expected proposal, got ${JSON.stringify(response)}`);
  return response;
}

test('complete proposes set_status completed for the single matching task', () => {
  const response = proposalOf('Complete my gym session', [makeTask('gym', 'Gym session'), makeTask('other', 'Pay bill')]);
  assert.deepEqual(response.action, { type: 'set_status', taskId: 'gym', status: 'completed' });
});

test('mark done and mark as completed phrasings map to the same action', () => {
  const tasks = [makeTask('r', 'Submit report')];
  assert.deepEqual(proposalOf('Mark my submit report done', tasks).action, { type: 'set_status', taskId: 'r', status: 'completed' });
  assert.deepEqual(proposalOf('Mark submit report as completed', tasks).action, { type: 'set_status', taskId: 'r', status: 'completed' });
});

test('completing a recurring task with an active occurrence says only the occurrence completes', () => {
  const tasks = [makeTask('w', 'Water plants', new Date(2026, 10, 12, 9).toISOString())];
  const response = proposalOf('Complete water plants', tasks, { w: makeReminder('w', { recurrence: 'weekly', occurrenceKey: new Date(2026, 10, 11, 9).toISOString() }) });
  assert.ok(response.message.includes('Complete'));
  assert.ok(response.message.includes('continues'));
});

test('recurring completion without occurrence tracking asks for clarification', () => {
  const tasks = [makeTask('w', 'Water plants')];
  assert.equal(resolveTaskEdit('Complete water plants', tasks, { w: makeReminder('w', { recurrence: 'daily' }) }, now)?.type, 'clarification');
});

test('waiting and reopen statuses produce set_status proposals', () => {
  assert.deepEqual(proposalOf('Mark fix bug as waiting', [makeTask('b', 'Fix bug')]).action, { type: 'set_status', taskId: 'b', status: 'waiting' });
  assert.deepEqual(proposalOf('Mark fix bug as active', [makeTask('b', 'Fix bug', null, { status: 'waiting' })]).action, { type: 'set_status', taskId: 'b', status: 'active' });
});

test('priority edit keeps due date, description, category, and the exact reminder input', () => {
  const due = new Date(2026, 10, 12, 14).toISOString();
  const task = makeTask('p', 'Pay electricity bill', due, { description: 'Monthly', category: 'Home' });
  const reminder = makeReminder('p', { offset: '15m', recurrence: 'weekly', weekdays: [] });
  const response = proposalOf('Change pay electricity bill priority to high', [task], { p: reminder });
  assert.equal(response.action.type, 'update_task');
  if (response.action.type !== 'update_task') return;
  assert.equal(response.action.taskId, 'p');
  assert.equal(response.action.task.priority, 'high');
  assert.equal(response.action.task.dueAt, due);
  assert.equal(response.action.task.description, 'Monthly');
  assert.equal(response.action.task.category, 'Home');
  assert.equal(response.action.reminder?.offset, '15m');
  assert.equal(response.action.reminder?.recurrence, 'weekly');
});

test('priority phrasing is not mistaken for a reschedule', () => {
  const response = proposalOf('Set call LIC priority to low', [makeTask('l', 'Call LIC', new Date(2026, 10, 12, 14).toISOString())]);
  assert.equal(response.action.type, 'update_task');
  if (response.action.type === 'update_task') assert.equal(response.action.task.dueAt, new Date(2026, 10, 12, 14).toISOString());
});
