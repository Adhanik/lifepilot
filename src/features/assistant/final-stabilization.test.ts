import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleAssistantMessage } from './assistant-flow';
import { resolveTaskEdit } from './task-edit';
import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';
import type { StoredOccurrence } from '@/features/reminders/followup-repository';

const now = new Date(2026, 10, 29, 12);
const today = new Date(2026, 10, 29, 21).toISOString();
const tomorrow = new Date(2026, 10, 30, 21).toISOString();

function makeTask(id = 'water', title = 'Drink water'): Task {
  return { id, title, description: null, category: null, priority: 'none', status: 'active', dueAt: new Date(2026, 10, 22, 21).toISOString(), dueHasTime: true, createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1 };
}
function makeReminder(taskId = 'water', occurrenceKey: string | null = today): Reminder {
  return { id: `r-${taskId}`, taskId, offset: 'due', customAt: null, recurrence: 'daily', weekdays: [], timezone: 'UTC', nextAt: occurrenceKey, notificationId: 'native-next', status: 'scheduled', snoozedUntil: null, createdAt: '', updatedAt: '', occurrenceKey };
}
function storedOccurrence(key: string, status: 'pending' | 'completed', reminderId = 'r-water'): StoredOccurrence {
  return { id: `${reminderId}:${key}`, reminderId, key, scheduledAt: key, status, completedAt: status === 'completed' ? new Date(2026, 10, 29, 22).toISOString() : null, snoozedUntil: null, automaticDelivered: 0, nextScheduledAt: null, automaticScheduled: 0, nextFollowupAt: null, notificationId: status === 'pending' ? 'native-next' : null, notificationKind: status === 'pending' ? 'initial' : null, initialDeliveredAt: null, lastDeliveryAt: null };
}
function completionAction(message: string, task = makeTask(), reminder = makeReminder()) {
  const response = resolveTaskEdit(message, [task], { [task.id]: reminder }, now);
  assert.equal(response?.type, 'proposal', message);
  if (response?.type !== 'proposal' || response.action.type !== 'set_status') assert.fail(`Expected completion proposal for ${message}`);
  return response.action;
}

test('natural completion variants separate task identity from today qualifier', () => {
  const variants = [
    'Complete my drink water task for today.',
    'Complete today’s drink water task.',
    "Complete today's drink water task",
    'Mark drink water as done for today',
    'Mark today’s drink water task as completed',
    'Complete drink water today',
    'I have completed my drink water task',
    'I’ve done my drink water task today',
    'Complete my drink water task',
    '  PLEASE   COMPLETE   MY DRINK WATER TASK FOR TODAY!!! ',
  ];
  for (const message of variants) assert.deepEqual(completionAction(message), { type: 'set_status', taskId: 'water', status: 'completed', occurrenceKey: today }, message);
});

test('temporal text in a task title remains part of its identity', () => {
  const task = makeTask('john', 'Call John in 2 days');
  for (const message of ['Complete Call John in 2 days', 'Complete my Call John in 2 days task for today']) {
    assert.equal(completionAction(message, task, makeReminder(task.id)).taskId, 'john');
  }
});

test('one-time tasks support natural completion without an occurrence key', () => {
  const task = makeTask('once', 'Take grocery');
  const reminder = { ...makeReminder(task.id, null), recurrence: 'once' as const };
  assert.deepEqual(completionAction('Make my Take grocery task as completed.', task, reminder), { type: 'set_status', taskId: 'once', status: 'completed' });
  assert.deepEqual(completionAction('I’ve done my Take grocery task today', task, reminder), { type: 'set_status', taskId: 'once', status: 'completed' });
});

test('explicit historical and future completion never substitutes today', () => {
  for (const message of ['Complete drink water yesterday', 'Mark drink water as done for tomorrow', 'Complete tomorrow’s drink water task']) {
    const response = resolveTaskEdit(message, [makeTask()], { water: makeReminder() }, now);
    assert.equal(response?.type, 'clarification', message);
  }
});

test('ambiguous task identity with a temporal qualifier still requires clarification', () => {
  const tasks = [makeTask('a', 'Drink water'), makeTask('b', 'Drink vitamins')];
  const response = resolveTaskEdit('Complete my drink task for today', tasks, { a: makeReminder('a'), b: makeReminder('b') }, now);
  assert.equal(response?.type, 'clarification');
  if (response?.type === 'clarification') assert.ok(response.message.includes('Drink water') && response.message.includes('Drink vitamins'));
});

test('missing occurrence history keeps the safe unresolved response', () => {
  const response = resolveTaskEdit('Complete drink water for today', [makeTask()], { water: makeReminder('water', tomorrow) }, now, []);
  assert.equal(response?.type, 'clarification');
  if (response?.type === 'clarification') assert.ok(response.message.includes('cannot identify'));
});

test('persisted completion produces a read-only answer with the actual next reminder', () => {
  const reminder = makeReminder('water', tomorrow);
  const occurrences = [storedOccurrence(today, 'completed'), storedOccurrence(tomorrow, 'pending')];
  const first = handleAssistantMessage('Complete my drink water task for today', null, [makeTask()], { water: reminder }, now, occurrences);
  const repeated = handleAssistantMessage('I’ve done my drink water task today', null, [makeTask()], { water: reminder }, now, occurrences);
  assert.deepEqual(repeated, first);
  assert.equal(first?.response.type, 'answer');
  if (first?.response.type === 'answer') {
    assert.ok(first.response.message.includes('already completed Drink water for today'));
    assert.ok(first.response.message.includes(new Date(tomorrow).toLocaleString()));
  }
  assert.equal(occurrences[1].status, 'pending');
});

test('pending, missing, or multiple same-day histories are not reported as already complete', () => {
  const reminder = makeReminder('water', tomorrow);
  for (const occurrences of [[], [storedOccurrence(today, 'pending')], [storedOccurrence(today, 'completed'), storedOccurrence(new Date(2026, 10, 29, 22).toISOString(), 'completed')]]) {
    assert.equal(resolveTaskEdit('Complete drink water today', [makeTask()], { water: reminder }, now, occurrences)?.type, 'clarification');
  }
});

test('an already-completed answer omits an unverified next reminder', () => {
  const reminder = { ...makeReminder('water', tomorrow), status: 'unscheduled' as const, notificationId: null };
  const response = resolveTaskEdit('Complete drink water today', [makeTask()], { water: reminder }, now, [storedOccurrence(today, 'completed')]);
  assert.equal(response?.type, 'answer');
  if (response?.type === 'answer') assert.ok(!response.message.includes('next reminder'));
});
