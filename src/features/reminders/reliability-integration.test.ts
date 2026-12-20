import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SQLiteDatabase } from 'expo-sqlite';
import { migrateDatabase } from '../../data/migrations';
import { createTask, getTask } from '../tasks/task-repository';
import { getReminder, updateSchedule } from './reminder-repository';
import { ensureOccurrence, getOccurrence } from './followup-repository';
import { processNotificationAction } from './notification-action-processor';
import { recoverRecurringOccurrence, reconcileFollowupWithAdapter, type FollowupRequest } from './followup-engine';

function connect(path: string) {
  const sql = new DatabaseSync(path);
  const adapter = {
    execAsync: async (query: string) => { sql.exec(query); },
    runAsync: async (query: string, ...args: any[]) => sql.prepare(query).run(...args),
    getFirstAsync: async (query: string, ...args: any[]) => sql.prepare(query).get(...args) ?? null,
    getAllAsync: async (query: string, ...args: any[]) => sql.prepare(query).all(...args),
    withExclusiveTransactionAsync: async (fn: any) => { sql.exec('BEGIN'); try { await fn(adapter); sql.exec('COMMIT'); } catch (error) { sql.exec('ROLLBACK'); throw error; } },
  };
  return { sql, db: adapter as unknown as SQLiteDatabase };
}
const due = new Date(2026, 11, 3, 21).toISOString();
const tomorrow = new Date(2026, 11, 4, 21).toISOString();
async function fixture() {
  const path = join(mkdtempSync(join(tmpdir(), 'lifepilot-4d-')), 'test.db');
  const connection = connect(path);
  const { db } = connection;
  await migrateDatabase(db);
  for (const id of ['water', 'other-water']) {
    await createTask(db, id, { title: 'Drink water', description: null, category: null, priority: 'none', status: 'active', dueAt: due, dueHasTime: true }, due);
    await db.runAsync("INSERT INTO reminders (id, task_id, offset, recurrence, weekdays, timezone, next_at, status, created_at, updated_at, occurrence_key) VALUES (?, ?, 'due', 'daily', '[]', 'Asia/Kolkata', ?, 'scheduled', ?, ?, ?)", 'r-' + id, id, due, due, due, due);
    await ensureOccurrence(db, 'r-' + id, due, due, due);
  }
  const requests: FollowupRequest[] = [];
  const native = {
    permissionGranted: async () => true,
    pending: async () => [...requests],
    schedule: async (request: FollowupRequest) => { const index = requests.findIndex(r => r.identifier === request.identifier); if (index >= 0) requests[index] = request; else requests.push(request); },
    cancel: async (id: string) => { const index = requests.findIndex(r => r.identifier === id); if (index >= 0) requests.splice(index, 1); },
  };
  const identity = { taskId: 'water', reminderId: 'r-water', occurrenceKey: due, policyGeneration: 1 };
  return { ...connection, path, native, requests, identity };
}

test('4D: snoozing Dec 3 to 22:34 retains the canonical recurring date through recovery', async () => {
  const f = await fixture();
  try {
    await processNotificationAction(f.db, 'delivered-water', 'snooze15', f.identity, f.native, new Date(2026, 11, 3, 22, 19));
    const reminder = (await getReminder(f.db, 'water'))!;
    assert.equal(reminder.nextAt, due);
    assert.equal(reminder.occurrenceKey, due);
    await recoverRecurringOccurrence(f.db, reminder, (await getTask(f.db, 'water'))!, f.native, new Date(2026, 11, 3, 22, 20));
    assert.equal((await getReminder(f.db, 'water'))!.occurrenceKey, due);
    assert.equal(f.requests.filter(r => r.reminderId === 'r-water' && r.kind === 'snooze').length, 1);
    assert.equal(f.requests.filter(r => r.reminderId === 'r-water' && r.kind === 'automatic').length, 1);
  } finally { f.sql.close(); }
});

test('4D: expired but pending occurrence is not advanced by startup recovery', async () => {
  const f = await fixture();
  try {
    const recovered = await recoverRecurringOccurrence(f.db, (await getReminder(f.db, 'water'))!, (await getTask(f.db, 'water'))!, f.native, new Date(2026, 11, 3, 22));
    assert.equal(recovered.occurrenceKey, due);
    assert.equal((await getOccurrence(f.db, 'r-water', due))!.status, 'pending');
  } finally { f.sql.close(); }
});

test('4D: completing a snoozed occurrence clears snooze and duplicate delivered actions never skip Dec 4', async () => {
  const f = await fixture();
  try {
    await processNotificationAction(f.db, 'initial', 'snooze15', f.identity, f.native, new Date(2026, 11, 3, 22, 19));
    await processNotificationAction(f.db, 'snoozed', 'done', f.identity, f.native, new Date(2026, 11, 3, 22, 35));
    const reminder = (await getReminder(f.db, 'water'))!;
    assert.equal(reminder.nextAt, tomorrow);
    assert.equal(reminder.snoozedUntil, null);
    assert.equal((await getOccurrence(f.db, 'r-water', due))!.snoozedUntil, null);
    await processNotificationAction(f.db, 'initial', 'done', f.identity, f.native, new Date(2026, 11, 4, 22));
    await processNotificationAction(f.db, 'snoozed', 'done', f.identity, f.native, new Date(2026, 11, 4, 22));
    assert.equal((await getReminder(f.db, 'water'))!.nextAt, tomorrow);
    assert.equal((await getOccurrence(f.db, 'r-other-water', due))!.status, 'pending');
    f.sql.close();
    const restarted = connect(f.path);
    try {
      await recoverRecurringOccurrence(restarted.db, (await getReminder(restarted.db, 'water'))!, (await getTask(restarted.db, 'water'))!, f.native, new Date(2026, 11, 4, 22));
      assert.equal((await getReminder(restarted.db, 'water'))!.nextAt, tomorrow);
      assert.equal((await getReminder(restarted.db, 'water'))!.snoozedUntil, null);
    } finally { restarted.sql.close(); }
  } finally { if (f.sql.isOpen) f.sql.close(); }
});

import { saveFollowupSettings, listNotificationPlans, listOccurrences } from './followup-repository';
import { defaultFollowupSettings } from './followup-policy';
import { recoverFollowupDeliveries, nativeRequestBudget } from './followup-engine';
import { pendingActionFeedback } from './notification-action-processor';
import { projectReminder, nextReminderLabel } from './reminder-state';
import { quickReminderInput } from '../tasks/quick-reminder';
import { saveReminder } from './reminder-repository';
const before = new Date(2026, 11, 3, 20);
const noQuiet = { start: '00:00', end: '00:00', timezone: 'Asia/Kolkata' };
async function reconcile(f: Awaited<ReturnType<typeof fixture>>, id = 'water', now = before) {
  return reconcileFollowupWithAdapter(f.db, (await getReminder(f.db, id))!, (await getTask(f.db, id))!, f.native, now);
}
for (const [mode, expected] of [['gentle', 0], ['balanced', 2], ['persistent', 22]] as const) {
  test(`4D: ${mode} queues eligible follow-ups before initial delivery without reopening`, async () => {
    const f = await fixture();
    try {
      await saveFollowupSettings(f.db, { ...defaultFollowupSettings, mode, quietHours: noQuiet });
      await reconcile(f);
      assert.equal(f.requests.filter(r => r.kind === 'initial').length, 2);
      assert.equal(f.requests.filter(r => r.kind === 'automatic').length, expected);
      if (mode === 'persistent') {
        for (const day of [3,4]) assert.ok(f.requests.filter(r => r.kind === 'automatic' && new Date(r.at).getDate() === day).length <= defaultFollowupSettings.dailyNotificationLimit);
        assert.ok(f.requests.every(r => Date.parse(r.at) <= Date.parse(due) + 48*3600000));
      }
      const snapshot = JSON.stringify(f.requests);
      await reconcile(f, 'water', new Date(2026,11,3,20,30));
      assert.equal(JSON.stringify(f.requests), snapshot);
      assert.ok(f.requests.every(r => r.occurrenceKey === due));
      assert.equal((await getReminder(f.db, 'water'))!.nextAt, due);
    } finally { f.sql.close(); }
  });
}

test('4D: Balanced override beats global Persistent and India quiet hours defer to 08:00', async () => {
  const f = await fixture();
  try {
    await saveFollowupSettings(f.db, { ...defaultFollowupSettings, mode: 'persistent', quietHours: { start: '21:30', end: '08:00', timezone: 'Asia/Kolkata' } });
    await f.db.runAsync("UPDATE reminders SET followup_mode = 'balanced' WHERE id = 'r-water'");
    await reconcile(f);
    assert.equal(f.requests.filter(r => r.reminderId==='r-water' && r.kind === 'automatic').length, 1);
    assert.equal(f.requests.find(r => r.reminderId==='r-water' && r.kind === 'automatic')!.at, new Date(2026,11,4,8,5).toISOString());
    assert.equal((await getTask(f.db,'water'))!.dueAt, due);
    const message = await pendingActionFeedback(f.db, (await getReminder(f.db,'water'))!, f.native, new Date(2026,11,3,23));
    assert.match(message, /Next follow-up Tomorrow/);
  } finally { f.sql.close(); }
});

test('4D: repeated Still pending retains native time and truthful projection, excludes expired initial', async () => {
  const f = await fixture();
  try {
    await saveFollowupSettings(f.db, { ...defaultFollowupSettings, quietHours: noQuiet });
    await reconcile(f);
    f.requests.splice(f.requests.findIndex(r => r.kind === 'initial'),1);
    const now = new Date(2026,11,3,21,10);
    const first = await processNotificationAction(f.db, 'pending-1', 'stillPending', f.identity, f.native, now);
    const firstAt = f.requests.find(r=>r.reminderId==='r-water')!.at;
    await processNotificationAction(f.db, 'pending-2', 'stillPending', f.identity, f.native, new Date(2026,11,3,21,20));
    assert.equal(f.requests.filter(r=>r.reminderId==='r-water').length,1); assert.equal(f.requests.find(r=>r.reminderId==='r-water')!.at,firstAt);
    assert.match(first.message, /Next follow-up/);
    const reminder = (await getReminder(f.db,'water'))!;
    const projected = projectReminder(reminder, (await getOccurrence(f.db,'r-water',due))!, now);
    assert.equal(projected.nextAt,due); assert.equal(projected.nextNotificationAt,firstAt);
    assert.match(nextReminderLabel(projected,now),/Next follow-up/);
    assert.equal(nextReminderLabel(projected,new Date(2026,11,4)), 'No upcoming notification scheduled');
    await recoverFollowupDeliveries(f.db,f.native,now);
    assert.equal((await getOccurrence(f.db,'r-water',due))!.automaticDelivered,0);
  } finally { f.sql.close(); }
});

test('4D: two same-title tasks share automatic allowance fairly without charging initials', async () => {
  const f = await fixture();
  try {
    await saveFollowupSettings(f.db, { ...defaultFollowupSettings, mode:'persistent', persistentIntervalMinutes:30, quietHours:noQuiet });
    await reconcile(f); await reconcile(f,'other-water');
    assert.equal(f.requests.length,24);
    assert.equal(f.requests.filter(r => r.kind === 'initial').length,2);
    assert.equal(f.requests.filter(r => r.kind === 'automatic').length,22);
    assert.equal(f.requests.filter(r => r.kind === 'automatic' && r.reminderId === 'r-water').length,11);
    const snapshot = JSON.stringify(f.requests);
    await reconcile(f); await reconcile(f,'other-water');
    assert.equal(JSON.stringify(f.requests),snapshot);
  } finally { f.sql.close(); }
});

test('4D: capacity admits initial reminders by evicting optional follow-ups, never exceeds budget', async () => {
  const f = await fixture();
  try {
    for (let i=0; i<nativeRequestBudget; i++) f.requests.push({ identifier:'foreign-'+i, reminderId:'other-'+i, taskId:'other-'+i, occurrenceKey:due, generation:1, kind:'automatic', at:tomorrow, title:'Other' });
    await reconcile(f);
    assert.equal(f.requests.length,nativeRequestBudget);
    assert.equal(f.requests.filter(r => r.reminderId === 'r-water' && r.kind === 'initial').length,1);
    assert.equal(f.requests.filter(r => r.reminderId === 'r-water' && r.kind === 'automatic').length,0);
  } finally { f.sql.close(); }
});

test('4D: full essential queue fails safely and does not evict another initial', async () => {
  const f = await fixture();
  try {
    for (let i=0; i<nativeRequestBudget; i++) f.requests.push({ identifier:'foreign-'+i, reminderId:'other-'+i, taskId:'other-'+i, occurrenceKey:due, generation:1, kind:'initial', at:tomorrow, title:'Other' });
    assert.equal(await reconcile(f),false);
    assert.equal(f.requests.length,nativeRequestBudget);
    assert.equal((await getOccurrence(f.db,'r-water',due))!.notificationId,null);
  } finally { f.sql.close(); }
});

test('4D: native rejection never yields a scheduled-success message; retry recovers exactly once', async () => {
  const f = await fixture();
  try {
    const schedule = f.native.schedule;
    f.native.schedule = async () => { throw new Error('native unavailable'); };
    const result = await processNotificationAction(f.db,'failed-pending','stillPending',f.identity,f.native,new Date(2026,11,3,21,10));
    assert.equal(result.scheduled,false); assert.match(result.message,/could not be scheduled/);
    assert.equal((await getOccurrence(f.db,'r-water',due))!.notificationId,null);
    f.native.schedule = schedule;
    await reconcile(f,'water',new Date(2026,11,3,21,11));
    await reconcile(f,'water',new Date(2026,11,3,21,12));
    assert.equal(f.requests.filter(r=>r.reminderId==='r-water').length,1);
  } finally { f.sql.close(); }
});

test('4D: partial native acceptance retains initial and retries only failed follow-up', async () => {
  const f = await fixture();
  try {
    const schedule = f.native.schedule;
    f.native.schedule = async request => { if(request.kind==='automatic') throw new Error('failed followup'); await schedule(request); };
    await reconcile(f);
    assert.equal(f.requests.filter(r=>r.reminderId==='r-water').length,1); assert.equal(f.requests[0].kind,'initial');
    const initialID = f.requests[0].identifier;
    f.native.schedule = schedule;
    await reconcile(f);
    assert.equal(f.requests.filter(r=>r.reminderId==='r-water').length,2); assert.equal(f.requests[0].identifier,initialID);
  } finally { f.sql.close(); }
});

test('4D: silently dropped native requests are not displayed as scheduled', async () => {
  const f = await fixture();
  try {
    f.native.schedule = async () => {};
    assert.equal(await reconcile(f),false);
    assert.ok((await listNotificationPlans(f.db)).every(p => p.state === 'failed' || p.state === 'planned'));
    assert.ok((await listNotificationPlans(f.db)).some(p=>p.state==='failed'));
    assert.equal((await getOccurrence(f.db,'r-water',due))!.notificationId,null);
  } finally { f.sql.close(); }
});

test('4D: elapsed requests are accounted once across restart, not represented as confirmed delivery', async () => {
  const f = await fixture();
  try {
    await saveFollowupSettings(f.db,{...defaultFollowupSettings,quietHours:noQuiet});
    await reconcile(f);
    f.requests.splice(0);
    await recoverFollowupDeliveries(f.db,f.native,new Date(2026,11,3,23));
    await recoverFollowupDeliveries(f.db,f.native,new Date(2026,11,3,23));
    assert.equal((await getOccurrence(f.db,'r-water',due))!.automaticDelivered,1);
    assert.ok((await listNotificationPlans(f.db)).every(p => p.state === 'elapsed'));
    f.sql.close(); const restart = connect(f.path);
    try {
      await reconcileFollowupWithAdapter(restart.db,(await getReminder(restart.db,'water'))!,(await getTask(restart.db,'water'))!,f.native,new Date(2026,11,4,8));
      assert.equal(f.requests.length,0);
      assert.equal((await getOccurrence(restart.db,'r-water',due))!.automaticDelivered,1);
    } finally { restart.sql.close(); }
  } finally { if(f.sql.isOpen) f.sql.close(); }
});

test('4D: policy change cancels optional requests and leaves another task independent', async () => {
  const f = await fixture();
  try {
    await reconcile(f); await reconcile(f,'other-water');
    const other = f.requests.filter(r => r.reminderId==='r-other-water');
    await f.db.runAsync("UPDATE reminders SET followup_mode = 'gentle' WHERE id = 'r-water'");
    await reconcile(f);
    assert.equal(f.requests.filter(r => r.reminderId==='r-water' && r.kind==='automatic').length,0);
    assert.deepEqual(f.requests.filter(r => r.reminderId==='r-other-water'),other);
  } finally { f.sql.close(); }
});

test('4D: creation overrides persist in initial save; Assistant-style omitted override remains Default', async () => {
  const f = await fixture();
  try {
    for (const mode of [undefined,'gentle','balanced','persistent'] as const) {
      const input = quickReminderInput('Drink water',new Date(due),true,true,'daily',false,before,undefined,mode);
      await saveReminder(f.db,'water',input.reminder);
      assert.equal((await getReminder(f.db,'water'))!.followupMode,mode??null);
    }
    assert.equal(quickReminderInput('No notification',new Date(due),true,false,'once',false,before,undefined,'persistent').reminder,null);
  } finally { f.sql.close(); }
});

test('4D: persisted planned request survives failure between native acceptance and ledger confirmation', async () => {
  const f = await fixture();
  try {
    const run = f.db.runAsync.bind(f.db);
    let interrupted = false;
    f.db.runAsync = (async (sql: string, ...args: any[]) => {
      if (!interrupted && sql.startsWith('UPDATE notification_requests SET state') && args[0] === 'scheduled') { interrupted = true; throw new Error('interrupted write'); }
      return (run as any)(sql,...args);
    }) as any;
    await reconcile(f);
    f.db.runAsync = run;
    await reconcile(f);
    assert.equal(f.requests.filter(r => r.reminderId==='r-water' && r.kind === 'initial').length,1);
    assert.equal(f.requests.filter(r => r.reminderId==='r-water' && r.kind === 'automatic').length,1);
    assert.equal(new Set(f.requests.map(r=>r.identifier)).size,f.requests.length);
    assert.ok((await listNotificationPlans(f.db)).every(p => p.state === 'scheduled'));
  } finally { f.sql.close(); }
});

test('4D: completing or deleting one task cancels its entire pre-scheduled queue', async () => {
  const f = await fixture();
  try {
    await reconcile(f); await reconcile(f,'other-water');
    await processNotificationAction(f.db,'done-water','done',f.identity,f.native,before);
    assert.equal(f.requests.filter(r => r.reminderId==='r-water' && r.occurrenceKey===due).length,0);
    assert.ok((await listNotificationPlans(f.db)).filter(p => p.reminderId==='r-water' && p.occurrenceKey===due).every(p => p.state==='cancelled'));
    await f.db.runAsync('UPDATE tasks SET deleted_at = ? WHERE id = ?', before.toISOString(), 'other-water');
    await reconcile(f,'other-water');
    assert.equal(f.requests.filter(r=>r.reminderId==='r-other-water').length,0);
    assert.ok(f.requests.some(r=>r.reminderId==='r-water' && r.occurrenceKey===tomorrow));
  } finally { f.sql.close(); }
});

test('4D: stale pending occurrence action cannot consume a newer pointer', async () => {
  const f = await fixture();
  try {
    await ensureOccurrence(f.db,'r-water',tomorrow,tomorrow,before.toISOString());
    await f.db.runAsync('UPDATE reminders SET occurrence_key = ?, next_at = ? WHERE id = ?',tomorrow,tomorrow,'r-water');
    const result = await processNotificationAction(f.db,'old-delivered','done',f.identity,f.native,new Date(2026,11,4,22));
    assert.equal(result.status,'ignored');
    assert.equal((await getOccurrence(f.db,'r-water',tomorrow))!.status,'pending');
    assert.equal((await getReminder(f.db,'water'))!.nextAt,tomorrow);
  } finally { f.sql.close(); }
});

test('4D: automatic native queue never grows beyond the finite horizon', async () => {
  const f = await fixture();
  try {
    await saveFollowupSettings(f.db,{...defaultFollowupSettings,mode:'persistent',persistentIntervalMinutes:15,dailyNotificationLimit:20,quietHours:noQuiet});
    await reconcile(f);
    assert.ok(f.requests.length<=nativeRequestBudget);
    assert.ok(f.requests.every(r=>Date.parse(r.at)<=Date.parse(due)+48*3600000));
    for (const day of [3,4,5]) assert.ok(f.requests.filter(r=>r.kind==='automatic' && new Date(r.at).getDate()===day).length<=20);
  } finally { f.sql.close(); }
});

test('4D: unknown native requests count toward capacity', async () => {
  const f = await fixture();
  try {
    (f.native as any).totalPendingCount = async () => nativeRequestBudget;
    assert.equal(await reconcile(f),false);
    assert.equal(f.requests.length,0);
  } finally { f.sql.close(); }
});

import { createTasks } from '../../data/migrations/001_create_tasks';
import { addDueTimePrecision } from '../../data/migrations/002_add_due_time_precision';
import { createReminders } from '../../data/migrations/003_create_reminders';
import { createConversations } from '../../data/migrations/004_create_conversations';
import { addPendingIntents } from '../../data/migrations/005_pending_intents';
import { addProposalIdentity } from '../../data/migrations/006_proposal_identity';
import { addMessageDrafts } from '../../data/migrations/007_message_drafts';
import { addFollowupPolicies } from '../../data/migrations/008_followup_policies';
import { addOccurrenceDelivery } from '../../data/migrations/009_occurrence_delivery';
test('4D: v9 upgrade imports pending request identities and preserves tasks, occurrences and durable actions', async () => {
  const f = connect(join(mkdtempSync(join(tmpdir(),'lifepilot-v9-')),'upgrade.db'));
  try {
    for (const sql of [createTasks,addDueTimePrecision,createReminders,createConversations,addPendingIntents,addProposalIdentity,addMessageDrafts,addFollowupPolicies,addOccurrenceDelivery]) await f.db.execAsync(sql);
    await f.db.execAsync("PRAGMA user_version = 9; UPDATE app_settings SET persistent_interval_minutes=240, daily_notification_limit=5, quiet_start='23:15', quiet_end='07:45';");
    await createTask(f.db,'existing',{title:'Existing user task',description:null,category:null,priority:'none',status:'active',dueAt:due,dueHasTime:true},due);
    await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,next_at,occurrence_key,status,created_at,updated_at) VALUES('r','existing','due','daily','[]','Asia/Kolkata',?,?,'scheduled',?,?)",due,due,due,due);
    await ensureOccurrence(f.db,'r',due,due,due);
    await f.db.runAsync("UPDATE reminder_occurrences SET notification_id='existing-native-id', notification_kind='initial', next_followup_at=? WHERE reminder_id='r'",due);
    await f.db.runAsync("INSERT INTO notification_events VALUES('existing-action','stillPending','existing','r',?,?)",due,due);
    const rows = await f.db.getAllAsync('SELECT * FROM tasks');
    const occurrences = await listOccurrences(f.db);
    await migrateDatabase(f.db); await migrateDatabase(f.db);
    assert.deepEqual(await f.db.getAllAsync('SELECT * FROM tasks'),rows);
    assert.deepEqual(await listOccurrences(f.db),occurrences);
    assert.equal((await listNotificationPlans(f.db))[0].identifier,'existing-native-id');
    assert.equal((await f.db.getAllAsync('SELECT * FROM notification_events')).length,1);
    assert.equal((await f.db.getFirstAsync<any>('PRAGMA user_version'))!.user_version,13);
    const preferences = await getFollowupSettings(f.db);
    assert.equal(preferences.persistentIntervalMinutes,240);
    assert.equal(preferences.dailyNotificationLimit,5);
    assert.equal(preferences.balancedIntervalMinutes,30);
    assert.equal(preferences.quietHours.start,'23:15');
    assert.equal(preferences.quietHours.end,'07:45');
  } finally { f.sql.close(); }
});

test('4D: distinct snooze deliveries retain their identities and history; duplicate actions remain idempotent', async () => {
  const f = await fixture();
  try {
    await processNotificationAction(f.db,'original-initial','snooze15',f.identity,f.native,new Date(2026,11,3,22,19));
    const first = f.requests.find(r=>r.kind==='snooze')!;
    f.requests.splice(f.requests.findIndex(r=>r.identifier===first.identifier),1);
    await processNotificationAction(f.db,first.identifier,'snooze15',f.identity,f.native,new Date(2026,11,3,22,35));
    const second = f.requests.find(r=>r.kind==='snooze')!;
    assert.notEqual(first.identifier,second.identifier);
    await processNotificationAction(f.db,first.identifier,'snooze15',f.identity,f.native,new Date(2026,11,3,22,36));
    assert.equal(f.requests.filter(r=>r.kind==='snooze').length,1);
    assert.equal(f.requests.find(r=>r.kind==='snooze')!.at,second.at);
    assert.equal((await listNotificationPlans(f.db)).filter(p=>p.kind==='snooze').length,2);
    assert.equal((await getReminder(f.db,'water'))!.occurrenceKey,due);
  } finally { f.sql.close(); }
});

test('4D: one-time completion clears reminder-level and occurrence snooze without erasing request history', async () => {
  const f = await fixture();
  try {
    await f.db.runAsync("UPDATE reminders SET recurrence='once' WHERE id='r-water'");
    await processNotificationAction(f.db,'initial-once','snooze15',f.identity,f.native,new Date(2026,11,3,22,19));
    await processNotificationAction(f.db,'snoozed-once','done',f.identity,f.native,new Date(2026,11,3,22,20));
    assert.equal((await getTask(f.db,'water'))!.status,'completed');
    assert.equal((await getReminder(f.db,'water'))!.snoozedUntil,null);
    assert.equal((await getReminder(f.db,'water'))!.notificationId,null);
    assert.equal((await getOccurrence(f.db,'r-water',due))!.snoozedUntil,null);
    assert.ok((await listNotificationPlans(f.db)).some(p=>p.kind==='snooze' && p.state==='cancelled'));
    assert.equal(f.requests.filter(r=>r.reminderId==='r-water').length,0);
  } finally { f.sql.close(); }
});

import { getFollowupSettings } from './followup-repository';
import { setFollowupTestEnabled, effectiveFollowupSettings, isFollowupTestEnabled } from './development-followup';
import { canLeaveAfterAction } from './action-navigation';

test('acceptance: Balanced override has one 30-minute follow-up; Default inherits Persistent subsequent two-hour spacing', async () => {
  const f = await fixture();
  try {
    await saveFollowupSettings(f.db,{...defaultFollowupSettings, mode:'persistent', persistentIntervalMinutes:120, quietHours:noQuiet, dailyNotificationLimit:30});
    await f.db.runAsync("UPDATE reminders SET followup_mode='balanced' WHERE task_id='water'");
    await reconcile(f); await reconcile(f,'other-water');
    const balanced = f.requests.filter(r => r.reminderId === 'r-water' && r.kind === 'automatic');
    const persistent = f.requests.filter(r => r.reminderId === 'r-other-water' && r.kind === 'automatic');
    assert.equal(balanced.length,1);
    assert.equal(Date.parse(balanced[0].at)-Date.parse(due),35*60000); // Deterministic ID tie-break: other-water first, water spaced five minutes later.
    assert.ok(persistent.length>1);
    assert.equal(Date.parse(persistent[0].at)-Date.parse(due),30*60000);
    assert.equal(Date.parse(persistent[1].at)-Date.parse(persistent[0].at),120*60000);
    const balancedSnapshot = JSON.stringify(balanced);
    await saveFollowupSettings(f.db,{...await getFollowupSettings(f.db),persistentIntervalMinutes:60});
    await reconcile(f); await reconcile(f,'other-water');
    assert.equal(JSON.stringify(f.requests.filter(r => r.reminderId === 'r-water' && r.kind === 'automatic')),balancedSnapshot);
    const changed = f.requests.filter(r => r.reminderId === 'r-other-water' && r.kind === 'automatic').sort((a,b)=>a.at.localeCompare(b.at));
    assert.equal(Date.parse(changed[1].at)-Date.parse(changed[0].at),60*60000);
    assert.equal(new Set(f.requests.map(r=>r.identifier)).size,f.requests.length);
  } finally { f.sql.close(); }
});

test('acceptance: quiet hours defer automatic requests, never an explicit reminder or manual snooze', async () => {
  const f = await fixture();
  try {
    await saveFollowupSettings(f.db,{...defaultFollowupSettings,quietHours:{...noQuiet,start:'20:00',end:'08:00'}});
    await reconcile(f);
    assert.equal(f.requests.find(r=>r.kind==='initial')!.at,due);
    assert.equal(f.requests.find(r=>r.kind==='automatic')!.at,new Date(2026,11,4,8).toISOString());
    await processNotificationAction(f.db,'quiet-initial','snooze15',f.identity,f.native,new Date(2026,11,3,21));
    assert.equal(f.requests.find(r=>r.kind==='snooze')!.at,new Date(2026,11,3,21,15).toISOString());
    assert.equal(f.requests.find(r=>r.kind==='automatic')!.at,new Date(2026,11,4,8).toISOString());
    assert.equal(f.requests.filter(r=>r.reminderId==='r-water' && r.kind==='automatic').length,1);
    assert.equal(f.requests.some(r=>r.kind==='initial'),false);
  } finally { f.sql.close(); }
});

test('acceptance: exhausted automatic allowance preserves explicit reminders and snoozes and does not queue a backlog', async () => {
  const f = await fixture();
  try {
    await saveFollowupSettings(f.db,{...defaultFollowupSettings,mode:'persistent',dailyNotificationLimit:1,quietHours:noQuiet});
    await reconcile(f);
    const first = f.requests.find(r=>r.kind==='automatic')!;
    const later = new Date(Date.parse(first.at)+1000);
    f.requests.splice(0,f.requests.length,...f.requests.filter(r=>Date.parse(r.at)>later.getTime()));
    await recoverFollowupDeliveries(f.db,f.native,later);
    await reconcile(f,'other-water',later);
    assert.equal(f.requests.filter(r=>r.kind==='initial').length,0); // Both already elapsed; neither is replayed.
    assert.equal(f.requests.filter(r=>r.kind==='automatic' && new Date(r.at).toDateString()===later.toDateString()).length,0);
    await processNotificationAction(f.db,'late-initial','snooze15',f.identity,f.native,later);
    assert.equal(f.requests.filter(r=>r.kind==='snooze').length,1);
    assert.equal(f.requests.filter(r=>r.kind==='automatic' && new Date(r.at).toDateString()===later.toDateString()).length,0);
    assert.equal((await listNotificationPlans(f.db)).filter(p=>p.state==='elapsed' && p.kind==='automatic').length,1);
  } finally { f.sql.close(); }
});

test('acceptance: device timezone follows local calendar after restart while retaining quiet-hour clock values', async () => {
  const f = await fixture(); const original = process.env.TZ;
  try {
    await saveFollowupSettings(f.db,{...defaultFollowupSettings,quietHours:{start:'22:15',end:'08:30',timezone:'device'}});
    process.env.TZ='America/New_York';
    assert.deepEqual((await getFollowupSettings(f.db)).quietHours,{start:'22:15',end:'08:30',timezone:'America/New_York'});
    process.env.TZ='Asia/Kolkata';
    assert.equal((await getFollowupSettings(f.db)).quietHours.timezone,'Asia/Calcutta');
  } finally { if (original === undefined) delete process.env.TZ; else process.env.TZ=original; f.sql.close(); }
});

test('acceptance: development acceleration uses actual engine, leaves preferences unchanged and safely cancels on disable', async () => {
  const f = await fixture();
  try {
    (globalThis as any).__DEV__=true;
    await saveFollowupSettings(f.db,{...defaultFollowupSettings,mode:'persistent',quietHours:noQuiet,persistentIntervalMinutes:120});
    const stored = await getFollowupSettings(f.db);
    setFollowupTestEnabled(true); assert.equal(isFollowupTestEnabled(),true);
    await reconcile(f);
    const accelerated = f.requests.filter(r=>r.reminderId==='r-other-water' && r.kind==='automatic');
    assert.equal(Date.parse(accelerated[0].at)-Date.parse(due),60000);
    assert.equal(Date.parse(accelerated[1].at)-Date.parse(accelerated[0].at),120000);
    assert.deepEqual(await getFollowupSettings(f.db),stored);
    setFollowupTestEnabled(false); await reconcile(f);
    assert.equal(Date.parse(f.requests.filter(r=>r.kind==='automatic'&&r.reminderId==='r-other-water').sort((a,b)=>a.at.localeCompare(b.at))[0].at)-Date.parse(due),30*60000);
    assert.equal(f.requests.some(r=>r.at===accelerated[0].at),false);
    (globalThis as any).__DEV__=false; setFollowupTestEnabled(true);
    assert.equal(isFollowupTestEnabled(),false); assert.deepEqual(effectiveFollowupSettings(stored),stored);
  } finally { setFollowupTestEnabled(false); delete (globalThis as any).__DEV__; f.sql.close(); }
});

test('acceptance: successful action dismisses empty or relevant forms only; drafts, stale results and scheduling failures stay visible', () => {
  assert.equal(canLeaveAfterAction('processed',true,'/tasks/new','water',[]),true);
  assert.equal(canLeaveAfterAction('processed',undefined,'/tasks/water','water',[]),true);
  assert.equal(canLeaveAfterAction('processed',true,'/tasks/other','water',[]),false);
  assert.equal(canLeaveAfterAction('processed',true,'/tasks/new','water',[{path:'/tasks/new',dirty:true}]),false);
  for (const status of ['retry','ignored','already_processed']) assert.equal(canLeaveAfterAction(status,true,'/tasks/new','water',[]),false);
  assert.equal(canLeaveAfterAction('processed',false,'/tasks/new','water',[]),false);
});

test('acceptance: automatic reservations use local midnight, not the UTC calendar boundary', async () => {
  const f = await fixture();
  try {
    await saveFollowupSettings(f.db,{...defaultFollowupSettings,mode:'persistent',dailyNotificationLimit:10,quietHours:noQuiet});
    await reconcile(f);
    const automatic = f.requests.filter(r=>r.kind==='automatic');
    const local = new Map<string,number>();
    for (const r of automatic) { const day = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(r.at)); local.set(day,(local.get(day)??0)+1); }
    assert.deepEqual([...local.values()],[10,10,2]);
    const utcDay = due.slice(0,10);
    assert.ok(automatic.filter(r=>r.at.startsWith(utcDay)).length>10, 'UTC must not incorrectly partition the local allowance');
    const snapshot = f.requests.map(r=>r.identifier).sort();
    f.sql.close(); const reopened=connect(f.path);
    try {
      await reconcileFollowupWithAdapter(reopened.db,(await getReminder(reopened.db,'water'))!, (await getTask(reopened.db,'water'))!,f.native,before);
      assert.deepEqual(f.requests.map(r=>r.identifier).sort(),snapshot);
    } finally { reopened.sql.close(); }
  } finally { if (f.sql.isOpen) f.sql.close(); }
});

test('acceptance: Gentle Still pending permits success feedback without claiming a scheduled request', async () => {
  const f=await fixture();
  try {
    await saveFollowupSettings(f.db,{...defaultFollowupSettings,mode:'gentle',quietHours:noQuiet});
    const result=await processNotificationAction(f.db,'gentle-observed','stillPending',f.identity,f.native,new Date(Date.parse(due)+1000));
    assert.equal(result.status,'processed'); assert.equal(result.scheduled,false); assert.equal(result.noScheduleRequired,true);
    assert.equal(f.requests.length,0); assert.equal((await getOccurrence(f.db,'r-water',due))!.status,'pending');
  } finally { f.sql.close(); }
});

test('acceptance: quiet-hour deferrals across tasks are staggered without moving explicit reminders or replaying on restart', async () => {
  const f=await fixture();
  try {
    await saveFollowupSettings(f.db,{...defaultFollowupSettings,quietHours:{...noQuiet,start:'20:00',end:'08:00'}});
    await reconcile(f); await reconcile(f,'other-water');
    const auto=f.requests.filter(r=>r.kind==='automatic').sort((a,b)=>a.at.localeCompare(b.at));
    assert.equal(auto.length,2); assert.equal(Date.parse(auto[1].at)-Date.parse(auto[0].at),300000);
    assert.equal(f.requests.filter(r=>r.kind==='initial' && r.at===due).length,2);
    const snapshot=JSON.stringify(f.requests);
    await reconcile(f); await reconcile(f,'other-water'); assert.equal(JSON.stringify(f.requests),snapshot);
  } finally { f.sql.close(); }
});


test('acceptance: silently dropped initial cannot be reported successful because an automatic request exists', async () => {
  const f=await fixture();
  try {
    await saveFollowupSettings(f.db,{...defaultFollowupSettings,quietHours:noQuiet});
    const schedule=f.native.schedule;
    f.native.schedule=async request => { if (request.kind !== 'initial') await schedule(request); };
    assert.equal(await reconcile(f),false);
    assert.equal(f.requests.length,0);
    assert.equal((await listNotificationPlans(f.db)).find(p=>p.kind==='initial')!.state,'failed');
    f.native.schedule=schedule;
    assert.equal(await reconcile(f),true);
    assert.equal(f.requests.filter(r=>r.reminderId==='r-water' && r.kind==='initial').length,1);
    assert.equal(f.requests.filter(r=>r.reminderId==='r-water' && r.kind==='automatic').length,1);
  } finally { f.sql.close(); }
});

import { schedulingOverview } from './followup-presentation';
test('V2 persisted same-time reservations explain the shared allowance without charging initials', async () => {
 const f=await fixture();
 try {
  await saveFollowupSettings(f.db,{...defaultFollowupSettings,mode:'persistent',persistentIntervalMinutes:120,dailyNotificationLimit:3,quietHours:noQuiet});
  await reconcile(f);await reconcile(f,'other-water');
  const reminders=[(await getReminder(f.db,'water'))!,(await getReminder(f.db,'other-water'))!];
  const report=schedulingOverview(reminders,await listOccurrences(f.db),await listNotificationPlans(f.db),await f.native.pending(),await getFollowupSettings(f.db),true,before);
  assert.equal(report.used,0);assert.equal(report.reserved,3);assert.equal(report.remaining,0);
  assert.equal(f.requests.filter(r=>r.kind==='initial').length,2);
  for(const task of report.tasks){assert.equal(task.next?.kind,'initial');assert.ok(task.automatic);assert.equal(task.mode,'persistent');}
 }finally{f.sql.close();}
});
