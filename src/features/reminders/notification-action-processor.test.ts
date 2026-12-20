import assert from 'node:assert/strict';
import { test } from 'node:test';
import { followupTestDatabase } from './followup-test-database';
import { ensureOccurrence, getOccurrence } from './followup-repository';
import { FollowupNativeAdapter, FollowupRequest } from './followup-engine';
import { processNotificationAction, processAssistantCompletion } from './notification-action-processor';
import type { Reminder } from './reminder-model';
import type { Task } from '@/features/tasks/task-model';

const at = '2026-11-14T09:00:00.000Z';
const now = new Date(at);
const reminder: Reminder = { id: 'r1', taskId: 't1', offset: 'due', customAt: null, recurrence: 'weekly', weekdays: [], timezone: 'UTC', nextAt: at, notificationId: null, status: 'scheduled', snoozedUntil: null, policyGeneration: 2, createdAt: '', updatedAt: '' };
const task: Task = { id: 't1', title: 'Call', description: null, category: null, priority: 'none', status: 'active', dueAt: at, dueHasTime: true, createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1 };
const identity = { taskId: task.id, reminderId: reminder.id, occurrenceKey: at, policyGeneration: 2 };
function setup(recurrence: Reminder['recurrence'] = 'weekly') {
  const { db, occurrences, events, reminders, tasks } = followupTestDatabase();
  reminders.set(task.id, { id: reminder.id, task_id: task.id, offset: reminder.offset, custom_at: null, recurrence, weekdays: '[]', timezone: 'UTC', next_at: at, notification_id: null, status: 'scheduled', snoozed_until: null, policy_generation: 2, created_at: '', updated_at: '' });
  tasks.set(task.id, { id: task.id, title: task.title, description: null, category: null, priority: 'none', status: 'active', due_at: at, due_has_time: 1, created_at: '', updated_at: '', completed_at: null, deleted_at: null, revision: 1 });
  const requests: FollowupRequest[] = [];
  const native: FollowupNativeAdapter = { permissionGranted: async () => true, pending: async () => [...requests], schedule: async (request) => { requests.push(request); }, cancel: async (id) => { const index = requests.findIndex((request) => request.identifier === id); if (index >= 0) requests.splice(index, 1); } };
  return { db, occurrences, events, reminders, tasks, native, requests };
}

test('duplicate Done delivery is durable and preserves a future recurrence', async () => {
  const { db, native, requests, events } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  requests.push({ identifier: 'old-auto', taskId: task.id, reminderId: reminder.id, occurrenceKey: at, generation: 2, kind: 'automatic', at, title: task.title });
  requests.push({ identifier: 'future', taskId: task.id, reminderId: reminder.id, occurrenceKey: '2026-11-21T09:00:00.000Z', generation: 2, kind: 'initial', at: '2026-11-21T09:00:00.000Z', title: task.title });
  const first = await processNotificationAction(db, 'request-1', 'done', { ...identity, policyGeneration: 1 }, native, now);
  const second = await processNotificationAction(db, 'request-1', 'done', identity, native, now);
  assert.equal(first.status, 'processed'); assert.equal(second.status, 'already_processed');
  assert.equal((await getOccurrence(db, reminder.id, at))?.status, 'completed');
  assert.deepEqual(requests.filter(r => r.kind === 'initial').map(r => r.identifier), ['future']);
  assert.equal(requests.filter(r => r.kind === 'automatic').length, 1);
  assert.equal(events.size, 1);
});


test('delivered expired one-time Done persists task and occurrence after restart', async () => {
  const { db, native, tasks, events } = setup('once');
  await ensureOccurrence(db, reminder.id, at, at, '2026-11-14T08:00:00.000Z');
  const resumed = new Date('2026-11-14T11:00:00.000Z');
  const first = await processNotificationAction(db, 'delivered-request', 'done', identity, native, resumed);
  assert.equal(first.status, 'processed');
  assert.equal(tasks.get(task.id)?.status, 'completed');
  assert.equal(tasks.get(task.id)?.completed_at, resumed.toISOString());
  assert.equal((await getOccurrence(db, reminder.id, at))?.status, 'completed');
  const restarted = await processNotificationAction(db, 'delivered-request', 'done', identity, native, new Date('2026-11-14T12:00:00.000Z'));
  assert.equal(restarted.status, 'already_processed');
  assert.equal(tasks.get(task.id)?.completed_at, resumed.toISOString());
  assert.equal(events.size, 1);
});

test('Snooze preserves due date, exact occurrence, and records only verified scheduling', async () => {
  const { db, native, requests, tasks, events } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  assert.equal((await processNotificationAction(db, 'request-2', 'snooze15', identity, native, now)).scheduled, true);
  assert.equal(requests[0].at, '2026-11-14T09:15:00.000Z');
  assert.equal(requests[0].occurrenceKey, at); assert.equal(tasks.get(task.id)?.due_at, at); assert.equal(events.size, 1);
});

test('Still pending preserves incomplete occurrence and applies automatic policy', async () => {
  const { db, native, requests, tasks, occurrences } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  const result = await processNotificationAction(db, 'request-3', 'stillPending', identity, native, now);
  assert.equal(result.scheduled, true); assert.equal(requests[0].kind, 'automatic');
  assert.equal(requests[0].at, '2026-11-14T09:30:00.000Z');
  assert.equal(occurrences.get(`${reminder.id}:${at}`)?.status, 'pending'); assert.equal(tasks.get(task.id)?.due_at, at);
});

test('stale identity, deleted tasks, and completed occurrences cannot modify newer state', async () => {
  const { db, native, requests, reminders, tasks } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  const newer = '2026-11-21T09:00:00.000Z';
  await ensureOccurrence(db, reminder.id, newer, newer, now.toISOString());
  assert.equal((await processNotificationAction(db, 'stale-1', 'snooze15', { ...identity, policyGeneration: 1 }, native, now)).status, 'ignored');
  assert.equal((await getOccurrence(db, reminder.id, newer))?.snoozedUntil, null);
  tasks.get(task.id)!.deleted_at = now.toISOString();
  assert.equal((await processNotificationAction(db, 'deleted', 'done', identity, native, now)).status, 'ignored');
  tasks.get(task.id)!.deleted_at = null; tasks.get(task.id)!.status = 'completed';
  assert.equal((await processNotificationAction(db, 'completed', 'snooze15', identity, native, now)).status, 'ignored');
  reminders.delete(task.id);
  assert.equal((await processNotificationAction(db, 'removed', 'done', identity, native, now)).status, 'ignored');
  assert.equal(requests.length, 0);
});


test('one-time Done completes task and duplicate delivery does not alter completion time', async () => {
  const { db, native, tasks, events } = setup('once');
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  await processNotificationAction(db, 'request-once', 'done', identity, native, now);
  const completedAt = tasks.get(task.id)?.completed_at;
  await processNotificationAction(db, 'request-once', 'done', identity, native, new Date('2026-11-14T10:00:00.000Z'));
  assert.equal(tasks.get(task.id)?.status, 'completed'); assert.equal(tasks.get(task.id)?.completed_at, completedAt); assert.equal(events.size, 1);
});

test('native scheduling failure does not claim success or corrupt task state', async () => {
  const { db, native, requests, tasks, events } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  native.schedule = async () => { throw new Error('native unavailable'); };
  const result = await processNotificationAction(db, 'failed', 'snooze15', identity, native, now);
  assert.equal(result.scheduled, false); assert.equal(events.size, 0); assert.equal(requests.length, 0);
  assert.equal(tasks.get(task.id)?.due_at, at); assert.equal((await getOccurrence(db, reminder.id, at))?.snoozedUntil, null);
});

test('denied permission does not claim a scheduled Still pending notification', async () => {
  const { db, native, requests, events } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  native.permissionGranted = async () => false;
  const result = await processNotificationAction(db, 'denied', 'stillPending', identity, native, now);
  assert.equal(result.scheduled, false); assert.equal(requests.length, 0); assert.equal(events.size, 1);
});

test('independent notifications retain independent occurrence identity', async () => {
  const { db, native, requests, reminders, tasks } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  const second = { ...identity, taskId: 't2', reminderId: 'r2', occurrenceKey: at };
  reminders.set('t2', { ...reminders.get(task.id)!, id: 'r2', task_id: 't2' });
  tasks.set('t2', { ...tasks.get(task.id)!, id: 't2' });
  await ensureOccurrence(db, 'r2', at, at, now.toISOString());
  await Promise.all([processNotificationAction(db, 'one', 'done', identity, native, now), processNotificationAction(db, 'two', 'snooze15', second, native, now)]);
  assert.equal((await getOccurrence(db, 'r1', at))?.status, 'completed');
  assert.equal((await getOccurrence(db, 'r2', at))?.status, 'pending'); assert.equal(requests[0].reminderId, 'r2');
});


test('interrupted completion is verified before claiming and is safe to redeliver', async () => {
  const { db, native, events } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  const result = await processNotificationAction(db, 'interrupted', 'done', identity, native, now);
  assert.equal(result.status, 'processed');
  await processNotificationAction(db, 'interrupted', 'done', identity, native, now);
  assert.equal(events.size, 1); assert.equal((await getOccurrence(db, reminder.id, at))?.status, 'completed');
});

test('a queued operation timeout leaves an incomplete action unclaimed for retry', async () => {
  const { db, native, events } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  const result = await processNotificationAction(db, 'queued', 'done', identity, native, now, async () => undefined);
  assert.equal(result.status, 'retry'); assert.equal(events.size, 0);
  assert.equal((await getOccurrence(db, reminder.id, at))?.status, 'pending');
});

test('in-app Snooze updates the visible reminder summary only after scheduling', async () => {
  const { db, native, reminders, tasks } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  await processNotificationAction(db, 'inapp:t1:2026-11-14T09:00:00.000Z', 'snooze15', identity, native, now);
  assert.equal(reminders.get(task.id)?.next_at, at); // Snooze changes delivery time, not recurrence identity.
  assert.equal(reminders.get(task.id)?.snoozed_until, '2026-11-14T09:15:00.000Z');
  assert.equal(tasks.get(task.id)?.due_at, at);
});

test('repeated in-app Still pending uses one durable action and preserves incomplete state', async () => {
  const { db, native, events, tasks } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  const requestId = 'inapp:t1:2026-11-14T09:00:00.000Z';
  await processNotificationAction(db, requestId, 'stillPending', identity, native, now);
  assert.equal((await processNotificationAction(db, requestId, 'stillPending', identity, native, now)).status, 'already_processed');
  assert.equal(tasks.get(task.id)?.status, 'active'); assert.equal(events.size, 1);
});

test('concurrent Done and Snooze cannot reverse completion or schedule a stale reminder', async () => {
  const { db, native, events, requests } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  const [snooze, done] = await Promise.all([
    processNotificationAction(db, 'snooze-race', 'snooze15', identity, native, now),
    processNotificationAction(db, 'done-race', 'done', identity, native, now),
  ]);
  assert.equal(done.status, 'processed'); assert.ok(['processed', 'ignored'].includes(snooze.status));
  assert.equal((await getOccurrence(db, reminder.id, at))?.status, 'completed');
  assert.equal(events.size, snooze.status === 'processed' ? 2 : 1); assert.equal(requests.filter((request) => request.occurrenceKey === at && request.kind === 'snooze').length, 0);
});

test('recurring Done creates and schedules exactly the next occurrence', async () => {
  const { db, native, requests, reminders } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  const result = await processNotificationAction(db, 'next', 'done', identity, native, now);
  assert.equal(result.scheduled, true);
  assert.equal(reminders.get(task.id)?.next_at, '2026-11-21T09:00:00.000Z');
  assert.deepEqual(requests.map(r => r.kind), ['initial','automatic']); assert.equal(requests[0].occurrenceKey, '2026-11-21T09:00:00.000Z');
  await processNotificationAction(db, 'next', 'done', identity, native, now);
  assert.equal(requests.length, 2);
});

test('recurring Still pending after an edit targets the current future occurrence, not completed history', async () => {
  const { db, native, requests, events } = setup();
  await ensureOccurrence(db, reminder.id, at, at, now.toISOString());
  const currentAt = '2026-11-21T09:00:00.000Z';
  await ensureOccurrence(db, reminder.id, currentAt, currentAt, now.toISOString());
  await processNotificationAction(db, 'past-done', 'done', identity, native, now);
  requests.length = 0;
  const result = await processNotificationAction(db, 'current-pending', 'stillPending', { ...identity, occurrenceKey: currentAt }, native, new Date(currentAt));
  assert.equal(result.status, 'processed');
  assert.equal((await getOccurrence(db, reminder.id, at))?.status, 'completed');
  assert.equal((await getOccurrence(db, reminder.id, currentAt))?.status, 'pending');
  assert.equal(requests[0].occurrenceKey, currentAt);
  assert.equal(events.size, 2);
});


test('assistant rejects stale occurrence proposals without completing the current occurrence', async () => {
  const { db, native, reminders } = setup();
  reminders.get(task.id)!.occurrence_key = at;
  await ensureOccurrence(db, reminder.id, at, at, at);
  await assert.rejects(processAssistantCompletion(db, task.id, '2026-11-13T09:00:00.000Z', native, now), /changed/);
  assert.equal((await getOccurrence(db, reminder.id, at))?.status, 'pending');
});
test('assistant completion preserves series and repeated execution cannot complete the next occurrence', async () => {
  const { db, native, reminders, tasks } = setup();
  reminders.get(task.id)!.occurrence_key = at;
  await ensureOccurrence(db, reminder.id, at, at, at);
  await processAssistantCompletion(db, task.id, at, native, now);
  assert.equal((await getOccurrence(db, reminder.id, at))?.status, 'completed');
  assert.equal(tasks.get(task.id)!.status, 'active');
  try { await processAssistantCompletion(db, task.id, at, native, now); } catch (error) { assert.match(String(error), /changed/); }
  assert.equal((await getOccurrence(db, reminder.id, '2026-11-21T09:00:00.000Z'))?.status, 'pending');
});
