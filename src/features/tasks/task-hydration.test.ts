import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import ts from 'typescript';
import { migrateDatabase } from '../../data/migrations';
import * as repository from './task-repository';
import { createSerialQueue } from '../reminders/native-notification-timeout';

const requireLocal = createRequire(resolve('package.json'));
const compiled = ts.transpileModule(readFileSync(resolve('src/features/tasks/TaskContext.tsx'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
}).outputText;
const tick = () => new Promise(resolve => setTimeout(resolve, 15));
function deferred<T = void>() { let resolve!: (v: T) => void; const promise = new Promise<T>(r => resolve = r); return { promise, resolve }; }
const input = { title: 'Persisted task', description: null, category: null, priority: 'none' as const, status: 'active' as const, dueAt: '2026-12-08T12:00:00.000Z', dueHasTime: true };

// Execute the real provider with controlled React hooks/native boundaries and real SQLite.
// This is a lifecycle harness, not a native React renderer.
async function fixture() {
  const sql = new DatabaseSync(':memory:');
  const db: any = {
    execAsync: async (q: string) => sql.exec(q),
    runAsync: async (q: string, ...a: any[]) => sql.prepare(q).run(...a),
    getAllAsync: async (q: string, ...a: any[]) => sql.prepare(q).all(...a),
    getFirstAsync: async (q: string, ...a: any[]) => sql.prepare(q).get(...a) ?? null,
    withExclusiveTransactionAsync: async (fn: any) => { sql.exec('BEGIN'); try { await fn(db); sql.exec('COMMIT'); } catch(e) { sql.exec('ROLLBACK'); throw e; } },
  };
  await migrateDatabase(db);
  await repository.createTask(db, 'existing', input, input.dueAt);
  return { sql, db };
}
function mount(db: any, options: { reconcile?: () => Promise<unknown>; list?: typeof repository.listTasks; overview?: () => Promise<unknown>; cancel?: () => Promise<void>; service?: Record<string,unknown> } = {}) {
  let cursor = 0, value: any, foreground: any, received: any;
  const slots: any[] = [], effects: (() => any)[] = [], cleanups: (() => void)[] = [], listeners = new Set<() => void>();
  const hooks = {
    createContext: () => ({ Provider: 'provider' }),
    useState: (initial: any) => { const i = cursor++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], (v: any) => { slots[i] = typeof v === 'function' ? v(slots[i]) : v; }]; },
    useRef: (v: any) => { const i = cursor++; return slots[i] ?? (slots[i] = { current: v }); },
    useCallback: (fn: any) => fn, useMemo: (fn: any) => fn(), useEffect: (fn: any) => effects.push(fn),
  };
  const service: any = {
    notificationQueueStatus: () => ({ pending: 0, lastError: null }),
    cancelReminder: options.cancel,
    reconcileReminders: options.reconcile ?? (async () => {}),
    getSchedulingOverview: options.overview ?? (async () => ({ tasks: [] })),
    subscribeSchedulingChanges: (fn: () => void) => { listeners.add(fn); return () => listeners.delete(fn); },
    ...options.service,
  };
  const module = { exports: {} as any };
  function load(id: string): any {
    if (id === 'react') return hooks;
    if (id === 'react/jsx-runtime') return { jsx: (t: any, props: any) => { if (t === 'provider') value = props.value; }, jsxs: (t: any, props: any) => { if (t === 'provider') value = props.value; } };
    if (id === 'expo-sqlite') return { useSQLiteContext: () => db };
    if (id === 'expo-router') return { usePathname: () => '/' };
    if (id === 'react-native') return { AppState: { addEventListener: (_: any, fn: any) => { foreground = fn; return { remove() {} }; } }, Alert: { alert() {} } };
    if (id === 'expo-notifications') return { addNotificationReceivedListener: (fn: any) => { received = fn; return { remove() {} }; }, getLastNotificationResponseAsync: async () => null, addNotificationResponseReceivedListener: () => ({ remove() {} }) };
    if (id.includes('notification-service')) return service;
    if (id === './task-repository') return { ...repository, listTasks: options.list ?? repository.listTasks };
    if (id.startsWith('@/')) return requireLocal(resolve('src', id.slice(2) + '.ts'));
    if (id.startsWith('./')) return requireLocal(resolve('src/features/tasks', id.slice(2) + '.ts'));
    return requireLocal(id);
  }
  new Function('require', 'exports', 'module', compiled)(load, module.exports, module);
  function render() { cursor = 0; effects.length = 0; module.exports.TaskProvider({ children: null }); return value; }
  render(); for (const effect of [...effects]) { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup); }
  return { read: render, foreground: (state = 'active') => foreground(state), received: () => received(), settled: () => listeners.forEach(fn => fn()), dispose: () => cleanups.forEach(fn => fn()) };
}

for (const mode of ['success', 'rejection', 'permanent stall'] as const) test(`hydration: populated SQLite independent of reconciliation ${mode}`, async () => {
  const f = await fixture(); const before = f.sql.prepare('select * from tasks').all();
  const h = mount(f.db, { reconcile: mode === 'rejection' ? async () => { throw Error('native failed'); } : mode === 'permanent stall' ? () => new Promise(() => {}) : undefined });
  assert.equal(h.read().loadState, 'loading'); await tick();
  assert.equal(h.read().tasks.length, 1); assert.equal(h.read().loadState, 'loaded'); assert.equal(h.read().error, null);
  h.foreground(); h.received(); await tick(); assert.equal(h.read().tasks.length, 1);
  assert.deepEqual(f.sql.prepare('select * from tasks').all(), before); h.dispose(); f.sql.close();
});
test('hydration: five-second timeout and late actual settlement retain persisted tasks', async () => {
  const f = await fixture(), queue = createSerialQueue(), gate = deferred();
  const h = mount(f.db, { reconcile: async () => { const done = await queue(async () => { await gate.promise; return true; }, undefined, () => h.settled()); if (!done) throw Error('pending'); } });
  await tick(); assert.equal(h.read().tasks.length, 1);
  await new Promise(r => setTimeout(r, 5100)); assert.equal(queue.status().state, 'pending'); assert.equal(h.read().tasks.length, 1);
  gate.resolve(); await tick(); assert.equal(queue.status().state, 'completed'); assert.equal(h.read().tasks.length, 1);
  h.dispose(); f.sql.close();
});
test('hydration: database failure exposes error, retry loads, empty is distinct', async () => {
  const f = await fixture(); let failed = true;
  const h = mount(f.db, { list: async db => { if (failed) throw Error('controlled SQLite failure'); return repository.listTasks(db); } });
  await tick(); assert.equal(h.read().loadState, 'error'); assert.match(h.read().error, /Retry/);
  failed = false; h.read().retryLoad(); assert.equal(h.read().loadState, 'loading'); await tick(); assert.equal(h.read().tasks.length, 1);
  h.dispose(); const empty = await fixture(); await empty.db.runAsync('DELETE FROM tasks'); // isolated in-memory test only
  const e = mount(empty.db); await tick(); assert.equal(e.read().loadState, 'empty'); e.dispose(); empty.sql.close(); f.sql.close();
});
test('hydration: create/edit/complete while native stalled, reload and preserve settings/ledger', async () => {
  const f = await fixture();
  f.sql.exec("UPDATE app_settings SET automatic_daily_limit=1; INSERT INTO reminders (id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at) VALUES ('old','existing','due','once','[]','device','2026-12-08T12:00:00Z','scheduled','2026-12-08T12:00:00Z','2026-12-08T12:00:00Z'); INSERT INTO notification_requests VALUES ('spent','old','occ','automatic','2026-12-08T12:00:00Z','elapsed','policy')");
  const beforeSettings = f.sql.prepare('select * from app_settings').all(), beforeLedger = f.sql.prepare('select * from notification_requests').all();
  const h = mount(f.db, { reconcile: () => new Promise(() => {}) }); await tick();
  await h.read().saveTask({ ...input, title: 'New task' }, undefined, undefined, 'new');
  assert.equal(h.read().tasks.length, 2);
  await h.read().saveTask({ ...input, title: 'Edited task' }, 'new');
  await h.read().changeStatus('new', 'completed'); assert.equal(h.read().tasks.find((t: any) => t.id === 'new').status, 'completed');
  h.dispose(); const reload = mount(f.db, { reconcile: () => new Promise(() => {}) }); await tick();
  assert.equal(reload.read().tasks.length, 2); assert.equal(reload.read().tasks.find((t: any) => t.id === 'new').title, 'Edited task');
  assert.deepEqual(f.sql.prepare('select * from app_settings').all(), beforeSettings); assert.deepEqual(f.sql.prepare('select * from notification_requests').all(), beforeLedger);
  reload.dispose(); f.sql.close();
});
test('hydration: old SQLite reads and late scheduling projections cannot overwrite newer changes', async () => {
  const f = await fixture(), oldRead = deferred<any[]>(), oldOverview = deferred<any>(); let reads = 0, overviews = 0;
  f.sql.exec("INSERT INTO reminders (id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at) VALUES ('r','existing','due','once','[]','device','2026-12-08T12:00:00Z','scheduled','2026-12-08T12:00:00Z','2026-12-08T12:00:00Z')");
  const snapshot = await repository.listTasks(f.db);
  const h = mount(f.db, { list: async db => ++reads === 1 ? oldRead.promise : repository.listTasks(db), overview: async () => ++overviews === 1 ? oldOverview.promise : ({ tasks: [{ taskId: 'existing', reason: 'Latest verified schedule' }] }) });
  h.foreground(); await tick(); await h.read().saveTask({ ...input, title: 'Newest title' }, 'existing');
  oldRead.resolve(snapshot); oldOverview.resolve({ tasks: [{ taskId: 'existing', reason: 'Stale schedule' }] }); await tick();
  assert.equal(h.read().tasks[0].title, 'Newest title'); assert.equal(h.read().reminders.existing.notificationReason, 'Latest verified schedule'); h.settled(); await tick(); assert.equal(h.read().tasks[0].title, 'Newest title');
  h.dispose(); f.sql.close();
});

test('hydration: persisted one-off completion remains visible when safe native cancellation times out', async () => {
  const f = await fixture();
  f.sql.exec("INSERT INTO reminders (id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at) VALUES ('r','existing','due','once','[]','device','2026-12-08T12:00:00Z','scheduled','2026-12-08T12:00:00Z','2026-12-08T12:00:00Z')");
  const queue = createSerialQueue(10); let cancelled = false;
  void queue(() => new Promise(() => {}));
  const h = mount(f.db, { cancel: async () => { const result = await queue(async () => { cancelled = true; return true; }); if (!result) throw Error('cancellation pending'); } });
  await tick(); await assert.rejects(h.read().changeStatus('existing', 'completed'), /pending/);
  assert.equal(h.read().tasks[0].status, 'completed'); assert.equal(cancelled, false); assert.equal(queue.status().state, 'pending');
  h.dispose(); f.sql.close();
});

test('hydration: permanently stalled native overview cannot block rows or persisted edits', async () => {
 const f=await fixture(); const h=mount(f.db,{overview:()=>new Promise(()=>{})});
 await tick();assert.equal(h.read().loadState,'loaded');
 await h.read().saveTask({...input,title:'Visible despite stalled metadata'},'existing');
 assert.equal(h.read().tasks[0].title,'Visible despite stalled metadata');h.dispose();f.sql.close();
});
test('hydration: late SQLite response after unmount cannot hydrate a disposed provider',async()=>{
 const f=await fixture(),gate=deferred<any[]>();const rows=await repository.listTasks(f.db);
 const h=mount(f.db,{list:()=>gate.promise});h.dispose();gate.resolve(rows);await tick();
 assert.equal(h.read().loadState,'loading');assert.deepEqual(h.read().tasks,[]);f.sql.close();
});

test('hydration: native snapshot for a different occurrence remains unverified without hiding tasks',async()=>{
 const f=await fixture();
 f.sql.exec("INSERT INTO reminders (id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key) VALUES ('r','existing','due','daily','[]','device','2026-12-10T12:00:00Z','scheduled','2026-12-08T12:00:00Z','2026-12-08T12:00:00Z','2026-12-10T12:00:00Z')");
 const h=mount(f.db,{overview:async()=>({tasks:[{taskId:'existing',occurrenceKey:'2026-12-09T12:00:00Z',reason:'Old snapshot',next:{at:'2026-12-09T12:00:00Z',kind:'initial'}}]})});
 await tick();assert.equal(h.read().tasks.length,1);assert.equal(h.read().reminders.existing.notificationVerification,'unverified');assert.equal(h.read().reminders.existing.nextNotificationAt,null);assert.notEqual(h.read().reminders.existing.notificationReason,'Old snapshot');h.dispose();f.sql.close();
});

test('hydration: unchanged verification is retained as explicitly stale during refresh',async()=>{
 const f=await fixture();await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key) VALUES('r','existing','due','once','[]','device',?,'scheduled',?,?,?)",input.dueAt,input.dueAt,input.dueAt,input.dueAt);
 const gate=deferred();let delay=false;const overview={tasks:[{taskId:'existing',occurrenceKey:input.dueAt,reason:'Verified',next:{at:input.dueAt,kind:'initial'}}]};
 const h=mount(f.db,{overview:async()=>{if(delay)await gate.promise;return overview;}});
 await tick();assert.equal(h.read().reminders.existing.notificationVerification,'verified');
 delay=true;h.settled();await tick();assert.equal(h.read().reminders.existing.notificationVerification,'stale');
 assert.ok(h.read().reminders.existing.notificationVerifiedAt);gate.resolve();await tick();assert.equal(h.read().reminders.existing.notificationVerification,'verified');h.dispose();f.sql.close();
});

test('hydration: new reminder acknowledges durable task and configuration before stalled native scheduling; duplicate save is idempotent',async()=>{
 const f=await fixture(), gate=deferred<boolean>();let schedules=0;
 const h=mount(f.db,{service:{getNotificationPermission:async()=>({granted:true}),scheduleReminder:async()=>{schedules++;assert.ok(await repository.getTask(f.db,'durable'));assert.ok(await f.db.getFirstAsync("SELECT * FROM reminders WHERE task_id='durable'"));return gate.promise;}}});
 await tick();const settings=f.sql.prepare('SELECT * FROM app_settings').all();
 const ri={offset:'due',customAt:null,recurrence:'daily',weekdays:[],followupMode:'gentle'};
 const outcome=await h.read().saveTask({...input,title:'Durable'},undefined,ri,'durable',{backgroundScheduling:true});
 assert.equal(outcome.schedulingPending,true);assert.equal(outcome.reminderScheduled,null);assert.equal((await repository.getTask(f.db,'durable'))?.title,'Durable');
 await h.read().saveTask(input,undefined,ri,'durable',{backgroundScheduling:true});await tick();assert.equal(schedules,1);
 assert.equal(f.sql.prepare("SELECT count(*) AS n FROM reminders WHERE task_id='durable'").get()!.n,1);assert.deepEqual(f.sql.prepare('SELECT * FROM app_settings').all(),settings);
 gate.resolve(true);await tick();assert.equal(h.read().creationScheduling.durable,'scheduled');h.dispose();f.sql.close();
});
test('hydration: failed reminder persistence rolls back new task and does not schedule',async()=>{
 const f=await fixture();let schedules=0;const h=mount(f.db,{service:{scheduleReminder:async()=>{schedules++;}}});await tick();
 f.sql.exec("CREATE TRIGGER reject_reminder BEFORE INSERT ON reminders BEGIN SELECT RAISE(ABORT,'controlled reminder write failure'); END");
 await assert.rejects(h.read().saveTask(input,undefined,{offset:'due',customAt:null,recurrence:'once',weekdays:[]},'rollback',{backgroundScheduling:true}),/controlled reminder/);
 assert.equal(await repository.getTask(f.db,'rollback'),null);assert.equal(schedules,0);h.dispose();f.sql.close();
});
test('hydration: native scheduling rejection after acknowledgment preserves durable rows',async()=>{
 const f=await fixture();const h=mount(f.db,{service:{getNotificationPermission:async()=>({granted:true}),scheduleReminder:async()=>{throw Error('native rejected');}}});await tick();
 const outcome=await h.read().saveTask(input,undefined,{offset:'due',customAt:null,recurrence:'once',weekdays:[]},'rejected',{backgroundScheduling:true});assert.equal(outcome.schedulingPending,true);
 await tick();assert.equal(h.read().creationScheduling.rejected,'failed');assert.ok(await repository.getTask(f.db,'rejected'));assert.ok(await f.db.getFirstAsync("SELECT * FROM reminders WHERE task_id='rejected'"));assert.equal(h.read().loadState,'loaded');h.dispose();f.sql.close();
});

test('hydration: permission denial and caller timeout remain distinct durable creation outcomes',async()=>{
 for(const permission of [false,true]){
  const f=await fixture();let calls=0;const h=mount(f.db,{service:{getNotificationPermission:async()=>({granted:permission,canAskAgain:false}),scheduleReminder:async()=>{calls++;return undefined;}}});await tick();
  await h.read().saveTask(input,undefined,{offset:'due',customAt:null,recurrence:'once',weekdays:[]},'pending',{backgroundScheduling:true});await tick();
  assert.equal(h.read().creationScheduling.pending,permission?'unverified':'disabled');assert.equal(calls,permission?1:0);assert.ok(await repository.getTask(f.db,'pending'));
  h.dispose();f.sql.close();
 }
});
test('hydration: changed policy invalidates cached prior verification while read is pending',async()=>{
 const f=await fixture();await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key) VALUES('r','existing','due','once','[]','device',?,'scheduled',?,?,?)",input.dueAt,input.dueAt,input.dueAt,input.dueAt);
 const gate=deferred();let delay=false;const overview={tasks:[{taskId:'existing',occurrenceKey:input.dueAt,reason:'Verified',next:{at:input.dueAt,kind:'initial'}}]};
 const h=mount(f.db,{overview:async()=>{if(delay)await gate.promise;return overview;}});await tick();assert.equal(h.read().reminders.existing.notificationVerification,'verified');
 await f.db.runAsync("UPDATE reminders SET policy_generation=policy_generation+1,followup_mode='gentle' WHERE id='r'");delay=true;h.settled();await tick();
 assert.equal(h.read().reminders.existing.notificationVerification,'unverified');assert.equal(h.read().reminders.existing.nextNotificationAt,null);
 gate.resolve();await tick();h.dispose();f.sql.close();
});

test('V7: repeated active and inactive alert transitions do not request full reconciliation',async()=>{
 const f=await fixture();let reconciles=0;const h=mount(f.db,{reconcile:async()=>{reconciles++;}});await tick();assert.equal(reconciles,1);
 h.foreground();h.foreground();await tick();assert.equal(reconciles,1);
 h.foreground('inactive');h.foreground('active');await tick();assert.equal(reconciles,1);
 h.foreground('background');h.foreground('inactive');h.foreground('active');await tick();assert.equal(reconciles,2);h.dispose();f.sql.close();
});
test('V7: newer verified snooze snapshot is cached with its own SQLite identity',async()=>{
 const f=await fixture();const key=input.dueAt, until='2026-12-20T12:15:00.000Z';
 await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key,notification_id) VALUES('r','existing','due','once','[]','device',?,'scheduled',?,?,?,'old')",key,key,key,key);
 const first=deferred<any>(),second=deferred<any>();let calls=0;
 const h=mount(f.db,{overview:()=>++calls===1?first.promise:second.promise});await tick();
 await f.db.runAsync("UPDATE reminders SET notification_id='snoozed',snoozed_until=? WHERE id='r'",until);
 const rr=requireLocal(resolve('src/features/reminders/reminder-repository.ts')),fr=requireLocal(resolve('src/features/reminders/followup-repository.ts')),state=requireLocal(resolve('src/features/reminders/reminder-state.ts'));
 await fr.ensureOccurrence(f.db,'r',key,key,key);await f.db.runAsync("UPDATE reminder_occurrences SET snoozed_until=?,notification_id='snoozed',next_followup_at=?,notification_kind='snooze' WHERE reminder_id='r'",until,until);
 const reminder=state.projectReminder(await rr.getReminder(f.db,'existing'),await fr.getOccurrence(f.db,'r',key));
 const task=await repository.getTask(f.db,'existing'),settings=await fr.getFollowupSettings(f.db);
 assert.ok(task);
 const snapshot={tasks:[{taskId:'existing',occurrenceKey:key,next:{at:until,kind:'snooze'},reason:'Verified snooze'}],verification:{existing:{reminder,identity:state.schedulingIdentity(reminder,task,settings),taskRevision:task.revision,verifiedAt:new Date().toISOString()}}};
 first.resolve(snapshot);await tick();assert.equal(h.read().reminders.existing.notificationVerification,'verified');h.settled();await tick();
 assert.equal(h.read().reminders.existing.notificationVerification,'stale');assert.equal(h.read().reminders.existing.nextNotificationAt,until);
 second.resolve(snapshot);await tick();h.dispose();f.sql.close();
});

test('V7: overview proof for a newer task edit cannot overwrite the current projection',async()=>{
 const f=await fixture(),gate=deferred<any>();const key=input.dueAt;
 await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key) VALUES('r','existing','due','once','[]','device',?,'scheduled',?,?,?)",key,key,key,key);
 const h=mount(f.db,{overview:()=>gate.promise});await tick();
 const task=await repository.getTask(f.db,'existing');assert.ok(task);
 gate.resolve({tasks:[{taskId:'existing',occurrenceKey:key,next:{at:key,kind:'initial'}}],verification:{existing:{reminder:{id:'r',occurrenceKey:key},taskRevision:task.revision+1,identity:'different',verifiedAt:new Date().toISOString()}}});await tick();
 assert.equal(h.read().reminders.existing.notificationVerification,'unverified');assert.equal(h.read().reminders.existing.nextNotificationAt,null);assert.equal(h.read().tasks.length,1);
 h.dispose();f.sql.close();
});

test('V8: failed overview ends subtle refresh and leaves last evidence explicitly unverified',async()=>{
 const f=await fixture();const key=input.dueAt;
 await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key) VALUES('r','existing','due','once','[]','device',?,'scheduled',?,?,?)",key,key,key,key);
 let fail=false;const h=mount(f.db,{overview:async()=>{if(fail)throw Error('native snapshot failed');return {tasks:[{taskId:'existing',occurrenceKey:key,next:{at:key,kind:'snooze'}}]};}});await tick();assert.equal(h.read().reminders.existing.notificationVerification,'verified');
 fail=true;h.settled();await tick();assert.equal(h.read().reminders.existing.notificationRefreshing,false);assert.equal(h.read().reminders.existing.notificationVerification,'stale');assert.equal(h.read().tasks.length,1);assert.match(h.read().reminders.existing.notificationReason,/unverified/);
 h.dispose();f.sql.close();
});

test('release: two queued direct completions cannot advance into the next recurring occurrence',async()=>{
 const f=await fixture();const key=input.dueAt,next='2026-12-09T12:00:00.000Z';let completed=0;
 await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key) VALUES('r','existing','due','daily','[]','device',?,'scheduled',?,?,?)",key,key,key,key);
 const h=mount(f.db,{service:{completeReminderOccurrence:async()=>{completed++;await f.db.runAsync("UPDATE reminders SET occurrence_key=?,next_at=? WHERE id='r'",next,next);return true;}}});
 try{await tick();const current=h.read();const first=current.changeStatus('existing','completed');const second=current.changeStatus('existing','completed');
 await first;await assert.rejects(second,/occurrence changed/);assert.equal(completed,1);assert.equal((await f.db.getFirstAsync('SELECT occurrence_key FROM reminders WHERE id=?','r')).occurrence_key,next);
 }finally{h.dispose();f.sql.close();}
});
