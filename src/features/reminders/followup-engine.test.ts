import assert from 'node:assert/strict';
import { test } from 'node:test';
import { followupTestDatabase } from './followup-test-database';
import { completeFollowupOccurrence, FollowupNativeAdapter, FollowupRequest, reconcileFollowupWithAdapter, recoverRecurringOccurrence, recoverFollowupDeliveries, snoozeFollowupWithAdapter } from './followup-engine';
import { saveFollowupSettings, getOccurrence, ensureOccurrence } from './followup-repository';
import { defaultFollowupSettings } from './followup-policy';
import type { Reminder } from './reminder-model';
import type { Task } from '@/features/tasks/task-model';

const at = '2026-11-14T09:00:00.000Z';
const reminder: Reminder = { id: 'r1', taskId: 't1', offset: 'due', customAt: null, recurrence: 'weekly', weekdays: [], timezone: 'UTC', nextAt: at, notificationId: 'legacy-preserved', status: 'scheduled', snoozedUntil: null, followupMode: 'balanced', createdAt: '', updatedAt: '' };
const task: Task = { id: 't1', title: 'Call', description: null, category: null, priority: 'none', status: 'active', dueAt: at, dueHasTime: true, createdAt: '', updatedAt: '', completedAt: null, deletedAt: null, revision: 1 };
function adapter(fail = false) {
  const requests: FollowupRequest[] = [];
  let schedules = 0;
  const native: FollowupNativeAdapter = {
    permissionGranted: async () => true,
    pending: async () => [...requests],
    schedule: async (request) => { schedules++; if (fail) throw new Error('native unavailable'); if (!requests.some((item) => item.identifier === request.identifier)) requests.push(request); },
    cancel: async (id) => { const index = requests.findIndex((item) => item.identifier === id); if (index >= 0) requests.splice(index, 1); },
  };
  return { native, requests, schedules: () => schedules };
}
const now = new Date('2026-11-13T09:00:00.000Z');

test('restart preserves a pending occurrence and never duplicates scheduling', async () => {
  const { db } = followupTestDatabase();
  const { native, requests, schedules } = adapter();
  assert.equal(await reconcileFollowupWithAdapter(db, reminder, task, native, now), true);
  const first = { ...requests[0] };
  const original = requests.map(request => ({ ...request }));
  assert.equal(await reconcileFollowupWithAdapter(db, reminder, task, native, now), true);
  assert.deepEqual(requests, original);
  assert.deepEqual(requests.map(r => r.kind), ['initial','automatic']);
  assert.equal(schedules(), 2);
  assert.equal(first.kind, 'initial');
  assert.equal(reminder.notificationId, 'legacy-preserved');
});

test('failed native scheduling clears unverified metadata and retry recovers', async () => {
  const { db } = followupTestDatabase();
  const failing = adapter(true);
  assert.equal(await reconcileFollowupWithAdapter(db, reminder, task, failing.native, now), false);
  assert.equal(failing.requests.length, 0);
  const recovered = adapter();
  assert.equal(await reconcileFollowupWithAdapter(db, reminder, task, recovered.native, now), true);
  assert.deepEqual(recovered.requests.map(r => r.kind), ['initial','automatic']);
});

test('repeated snoozes preserve explicit time and create one request', async () => {
  const { db } = followupTestDatabase();
  const { native, requests, schedules } = adapter();
  const until = '2026-11-13T22:30:00.000Z';
  await Promise.all([snoozeFollowupWithAdapter(db, reminder, task, until, native, now), snoozeFollowupWithAdapter(db, reminder, task, until, native, now)]);
  assert.equal(schedules(), 2);
  assert.equal(requests.filter(r => r.kind === 'snooze').length, 1);
  assert.equal(requests.filter(r => r.kind === 'automatic').length, 1);
  assert.equal(requests[0].at, until);
  assert.equal(requests[0].kind, 'snooze');
});

test('completion cancels only its occurrence, not another occurrence or task', async () => {
  const { db } = followupTestDatabase();
  const { native, requests } = adapter();
  await reconcileFollowupWithAdapter(db, reminder, task, native, now);
  const other = { ...requests[0], identifier: 'other', reminderId: 'other-reminder', occurrenceKey: 'other-key' };
  requests.push(other);
  assert.equal(await completeFollowupOccurrence(db, reminder.id, at, native, '2026-11-14T10:00:00.000Z'), true);
  assert.equal(await completeFollowupOccurrence(db, reminder.id, at, native, '2026-11-14T10:00:00.000Z'), false);
  assert.deepEqual(requests, [other]);
  assert.equal(task.status, 'active');
});
test('recovery records due initial delivery once and schedules at most one balanced follow-up', async () => {
  const { db } = followupTestDatabase();
  const { native, requests, schedules } = adapter();
  const due = new Date('2026-11-14T09:00:00.000Z');
  await reconcileFollowupWithAdapter(db, reminder, task, native, now);
  requests.splice(0, 1);
  await recoverFollowupDeliveries(db, native, due);
  await recoverFollowupDeliveries(db, native, due);
  await reconcileFollowupWithAdapter(db, reminder, task, native, due);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].kind, 'automatic');
  assert.equal(requests[0].at, '2026-11-14T09:30:00.000Z');
  assert.equal(schedules(), 2);
});
test('automatic daily limit excludes initial reminders', async () => {
  const { db } = followupTestDatabase();
  await saveFollowupSettings(db, { ...defaultFollowupSettings, mode: 'persistent', dailyNotificationLimit: 1 });
  const { native, requests } = adapter();
  const due = new Date('2026-11-14T09:00:00.000Z');
  await reconcileFollowupWithAdapter(db, { ...reminder, followupMode: null }, task, native, now);
  requests.splice(0, 1);
  await recoverFollowupDeliveries(db, native, due);
  await reconcileFollowupWithAdapter(db, { ...reminder, followupMode: null }, task, native, due);
  assert.equal(requests.filter(r=>r.at.slice(0,10)==='2026-11-14').length, 1);
  assert.equal(requests.length,2); // Tomorrow is budgeted independently, before native admission.
  assert.equal(requests[0].kind, 'automatic');
});
test('permission denial leaves task data and does not schedule', async () => {
  const { db } = followupTestDatabase();
  const { native, requests } = adapter();
  native.permissionGranted = async () => false;
  assert.equal(await reconcileFollowupWithAdapter(db, reminder, task, native, now), false);
  assert.equal(requests.length, 0);
});
test('gentle schedules the initial notification but never an automatic follow-up', async () => {
  const { db } = followupTestDatabase();
  const { native, requests, schedules } = adapter();
  await reconcileFollowupWithAdapter(db, { ...reminder, followupMode: 'gentle' }, task, native, now);
  requests.splice(0, 1);
  const due = new Date('2026-11-14T09:00:00.000Z');
  await recoverFollowupDeliveries(db, native, due);
  await reconcileFollowupWithAdapter(db, { ...reminder, followupMode: 'gentle' }, task, native, due);
  assert.equal(requests.length, 0);
  assert.equal(schedules(), 1);
});
test('restart cancels a completed occurrence while preserving other tasks', async () => {
  const { db } = followupTestDatabase();
  const { native, requests } = adapter();
  await reconcileFollowupWithAdapter(db, reminder, task, native, now);
  const other = { ...requests[0], identifier: 'other', reminderId: 'other-reminder', occurrenceKey: 'other-key' };
  requests.push(other);
  await completeFollowupOccurrence(db, reminder.id, at, native, '2026-11-14T10:00:00.000Z');
  requests.push({ ...other, identifier: 'stale', reminderId: reminder.id, occurrenceKey: at });
  await reconcileFollowupWithAdapter(db, reminder, task, native, new Date('2026-11-14T11:00:00.000Z'));
  assert.deepEqual(requests.map((request) => request.identifier), ['other']);
});
test('settings changes replace automatic follow-ups once and preserve other requests', async () => {
  const { db } = followupTestDatabase();
  const { native, requests, schedules } = adapter();
  const due = new Date('2026-11-14T09:00:00.000Z');
  await reconcileFollowupWithAdapter(db, reminder, task, native, now);
  requests.splice(0, 1);
  await recoverFollowupDeliveries(db, native, due);
  await reconcileFollowupWithAdapter(db, reminder, task, native, due);
  const other = { ...requests[0], identifier: 'other', reminderId: 'other-reminder', occurrenceKey: 'other' };
  requests.push(other);
  await saveFollowupSettings(db, { ...defaultFollowupSettings, quietHours: { start: '09:30', end: '12:00', timezone: 'UTC' } });
  await reconcileFollowupWithAdapter(db, reminder, task, native, due);
  await reconcileFollowupWithAdapter(db, reminder, task, native, due);
  assert.deepEqual(requests.map((request) => request.identifier).sort(), ['followup:r1:2026-11-14T09:00:00.000Z:automatic:2026-11-14T12:00:00.000Z', 'other'].sort());
  assert.equal(requests.find((request) => request.reminderId === reminder.id)?.at, '2026-11-14T12:00:00.000Z');
  assert.equal(schedules(), 3);
});
test('per-task gentle override cancels automatic follow-up after settings change', async () => {
  const { db } = followupTestDatabase();
  const { native, requests } = adapter();
  const due = new Date('2026-11-14T09:00:00.000Z');
  await reconcileFollowupWithAdapter(db, reminder, task, native, now);
  requests.splice(0, 1);
  await recoverFollowupDeliveries(db, native, due);
  await reconcileFollowupWithAdapter(db, reminder, task, native, due);
  await reconcileFollowupWithAdapter(db, { ...reminder, followupMode: 'gentle' }, task, native, due);
  assert.equal(requests.length, 0);
});

test('native scheduling failure after recurring Done recovers on restart without duplicating history', async () => {
  const { db } = followupTestDatabase();
  const failing = adapter(true);
  const currentAt = '2026-11-20T04:57:00.000Z'; // 10:27 AM in Kolkata.
  const daily: Reminder = { ...reminder, recurrence: 'daily', nextAt: currentAt, occurrenceKey: currentAt };
  await ensureOccurrence(db, reminder.id, currentAt, currentAt, '2026-11-19T04:00:00.000Z');
  await completeFollowupOccurrence(db, reminder.id, currentAt, failing.native, '2026-11-20T05:00:00.000Z');
  const nextAt = '2026-11-21T05:57:00.000Z'; // 11:27 AM next day after the edit.
  const edited: Task = { ...task, dueAt: nextAt };
  const failed = await recoverRecurringOccurrence(db, daily, edited, failing.native, new Date('2026-11-20T05:30:00.000Z'));
  assert.equal(failed.nextAt, nextAt);
  assert.equal(failing.requests.length, 0);
  const recoveredAdapter = adapter();
  const recovered = await recoverRecurringOccurrence(db, failed, edited, recoveredAdapter.native, new Date('2026-11-20T05:31:00.000Z'));
  await reconcileFollowupWithAdapter(db, recovered, edited, recoveredAdapter.native, new Date('2026-11-20T05:31:00.000Z'));
  assert.equal(recovered.nextAt, nextAt);
  assert.equal(recoveredAdapter.requests.filter(r => r.kind === 'initial').length, 1);
  assert.equal(recoveredAdapter.requests.filter(r => r.kind === 'automatic').length, 1);
  assert.equal(recoveredAdapter.requests[0].at, nextAt);
  assert.equal(recoveredAdapter.requests[0].kind, 'initial');
  await recoverRecurringOccurrence(db, recovered, edited, recoveredAdapter.native, new Date('2026-11-20T05:32:00.000Z'));
  assert.equal(recoveredAdapter.requests.filter(r => r.kind === 'initial').length, 1);
  assert.equal(recoveredAdapter.requests.filter(r => r.kind === 'automatic').length, 1);
});

test('19 November restart advances completed 18 November daily occurrence without deleting history', async () => {
  const { db } = followupTestDatabase();
  const { native, requests } = adapter();
  const oldAt = '2026-11-18T03:50:00.000Z'; // 9:20 AM in Kolkata on 18 November.
  const daily: Reminder = { ...reminder, recurrence: 'daily', nextAt: oldAt, occurrenceKey: oldAt, notificationId: 'stale-request' };
  const dailyTask: Task = { ...task, title: 'Drink seeds powder', dueAt: oldAt };
  requests.push({ identifier: 'stale-request', taskId: task.id, reminderId: reminder.id, occurrenceKey: oldAt, generation: 1, kind: 'initial', at: oldAt, title: dailyTask.title });
  await ensureOccurrence(db, reminder.id, oldAt, oldAt, '2026-11-17T03:00:00.000Z');
  await completeFollowupOccurrence(db, reminder.id, oldAt, native, '2026-11-18T04:00:00.000Z');
  const current = await recoverRecurringOccurrence(db, daily, dailyTask, native, new Date('2026-11-19T03:00:00.000Z'));
  assert.equal(current.nextAt, '2026-11-19T03:50:00.000Z');
  assert.equal(current.occurrenceKey, current.nextAt);
  assert.equal(requests.filter(r => r.kind === 'initial').length, 1); assert.equal(requests[0].occurrenceKey, current.nextAt);
  assert.equal(requests.filter(r => r.kind === 'automatic').length, 1);
  const historical = await getOccurrence(db, reminder.id, oldAt);
  assert.equal(historical?.status, 'completed');
  assert.equal(historical?.completedAt, '2026-11-18T04:00:00.000Z');
});

test('pending recurring occurrence avoids unnecessary native enumeration',async()=>{
 const {db}=followupTestDatabase();const r={...reminder,occurrenceKey:at};await ensureOccurrence(db,r.id,at,at,now.toISOString());
 const {native}=adapter();native.pending=async()=>{throw Error('unnecessary native read');};
 assert.deepEqual(await recoverRecurringOccurrence(db,r,task,native,now,async op=>op(),true),r);
});
test('cached existing requests are still checked by final native verification',async()=>{
 const {db}=followupTestDatabase();const {native,requests}=adapter();const r={...reminder,followupMode:'gentle' as const};
 await reconcileFollowupWithAdapter(db,r,task,native,now);assert.equal(requests.length,1);
 let reads=0;const original=native.pending;
 // Determine pass read count on the unchanged schedule; then remove at its final read.
 native.pending=async()=>{reads++;return original();};await reconcileFollowupWithAdapter(db,r,task,native,now);const finalRead=reads;reads=0;
 native.pending=async()=>{reads++;if(reads===finalRead)requests.splice(0);return original();};
 assert.equal(await reconcileFollowupWithAdapter(db,r,task,native,now),false);
});
