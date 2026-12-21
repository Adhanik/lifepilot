import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {migrateDatabase} from '../../data/migrations';
import {createTask,listTasks} from '../tasks/task-repository';
import {createSerialQueue,settleNativeNotification} from './native-notification-timeout';
import {createOperationMonitor} from './operation-monitor';
const req=createRequire(resolve('package.json'));
const code=ts.transpileModule(readFileSync(resolve('src/features/reminders/notification-service.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const tick=()=>new Promise(r=>setTimeout(r,20));
function deferred(){let resolve!:()=>void;return {promise:new Promise<void>(r=>resolve=r),release:()=>resolve()};}
async function fixture(overrides:Record<string,any>={}){
 const sql=new DatabaseSync(':memory:');let transactions=0;
 const db:any={execAsync:async(q:string)=>sql.exec(q),runAsync:async(q:string,...a:any[])=>sql.prepare(q).run(...a),getAllAsync:async(q:string,...a:any[])=>sql.prepare(q).all(...a),getFirstAsync:async(q:string,...a:any[])=>sql.prepare(q).get(...a)??null,
 withExclusiveTransactionAsync:async(fn:any)=>{transactions++;sql.exec('BEGIN');try{await fn(db);sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}finally{transactions--;}}};
 await migrateDatabase(db);await createTask(db,'persisted',{title:'Keep task',description:null,category:null,priority:'none',status:'active',dueAt:'2026-12-08T12:00:00Z',dueHasTime:true},'2026-12-08T12:00:00Z');
 const native={setNotificationHandler(){},setNotificationCategoryAsync:async()=>{},getAllScheduledNotificationsAsync:async()=>[],getPresentedNotificationsAsync:async()=>[],getPermissionsAsync:async()=>({granted:true}),...overrides};
 const monitor=createOperationMonitor();const module={exports:{} as any};
 function load(id:string):any{
  if(id==='expo-notifications')return native;if(id==='react-native')return {Platform:{OS:'ios'}};
  if(id==='./native-notification-timeout')return {createSerialQueue:()=>createSerialQueue(40),settleNativeNotification:(p:any,f:any)=>settleNativeNotification(p,f,40)};
  if(id==='./operation-monitor')return {notificationOperations:monitor};
  if(id.startsWith('@/'))return req(resolve('src',id.slice(2)+'.ts'));
  if(id.startsWith('./'))return req(resolve('src/features/reminders',id.slice(2)+'.ts'));
  return req(id);
 }
 new Function('require','exports','module',code)(load,module.exports,module);
 return {sql,db,api:module.exports,monitor,transactions:()=>transactions};
}
test('service: hung category registration exposes exact active API, bounded backlog and safe SQLite partial diagnostics',async()=>{
 const gate=deferred();const f=await fixture({setNotificationCategoryAsync:()=>gate.promise});const before=f.sql.prepare('select * from tasks').all();
 const first=f.api.reconcileReminders(f.db,[]).catch(()=>{});await tick();
 const more=Array.from({length:12},()=>f.api.reconcileReminders(f.db,[]).catch(()=>{}));
 const snapshots=Array.from({length:8},()=>f.api.getSchedulingOverview(f.db).catch(()=>null));
 const report=await f.api.notificationDiagnostics(f.db);await Promise.all([first,...more,...snapshots]);
 assert.equal(report.snapshotConsistent,false);assert.equal(report.pending,null);assert.equal(report.summary,null);assert.equal(report.sqlite.taskCount,1);assert.equal(report.sqlite.availableSlots,null);
 assert.equal(report.queue.active.name,'reconcile reminders');assert.ok(report.operations.active.some((o:any)=>o.name==='native.setNotificationCategoryAsync'));
 assert.ok(f.api.notificationQueueStatus().pending<=4);assert.equal(f.transactions(),0);assert.equal((await listTasks(f.db)).length,1);assert.deepEqual(f.sql.prepare('select * from tasks').all(),before);
 gate.release();await tick();await tick();assert.equal(f.api.notificationQueueStatus().pending,0);
 assert.equal((await f.api.notificationDiagnostics(f.db)).snapshotConsistent,true);f.sql.close();
});
test('service: rejected native snapshot returns partial data and subsequent inspection recovers',async()=>{
 let reject=true;const f=await fixture({getPresentedNotificationsAsync:async()=>{if(reject)throw Error('presented unavailable');return [];}});
 const partial=await f.api.notificationDiagnostics(f.db);assert.equal(partial.completeness,'partial');assert.equal(partial.sqlite.taskCount,1);
 assert.ok(partial.operations.recent.some((e:any)=>e.name==='native.getPresentedNotificationsAsync'&&e.state==='failed'));
 reject=false;assert.equal((await f.api.notificationDiagnostics(f.db)).snapshotConsistent,true);f.sql.close();
});
test('service: delayed read holds mutation lane, returns partial and caches late complete snapshot as stale on later failure',async()=>{
 const gate=deferred();let delay=true, reject=false;const f=await fixture({getAllScheduledNotificationsAsync:async()=>{if(reject)throw Error('native read unavailable');if(delay)await gate.promise;return [];}});
 const partial=await f.api.notificationDiagnostics(f.db);assert.equal(partial.snapshotConsistent,false);assert.equal(f.transactions(),0);
 let settled=0;f.api.subscribeSchedulingChanges(()=>settled++);const mutation=f.api.reconcileReminders(f.db,[]).catch(()=>{});
 await tick();assert.equal(settled,0);delay=false;gate.release();await mutation;await tick();
 const complete=await f.api.notificationDiagnostics(f.db);assert.equal(complete.snapshotConsistent,true);assert.equal(settled,1);
 reject=true;const stale=await f.api.notificationDiagnostics(f.db);assert.equal(stale.lastConsistentSnapshot.stale,true);assert.equal(stale.pending,null);assert.equal(stale.lastConsistentSnapshot.capturedAt,complete.snapshotAt);
 f.sql.close();
});
test('service: failed SQLite partial snapshot remains explicit unknown, not an empty native list',async()=>{
 const f=await fixture({getAllScheduledNotificationsAsync:async()=>{throw Error('native unavailable');}});
 const original=f.db.withExclusiveTransactionAsync;f.db.withExclusiveTransactionAsync=async()=>{throw Error('sqlite unavailable');};
 const report=await f.api.notificationDiagnostics(f.db);assert.equal(report.sqlite,null);assert.equal(report.pending,null);assert.equal(report.completeness,'partial');f.db.withExclusiveTransactionAsync=original;f.sql.close();
});

import {createSettingsSaver} from './settings-save';
import {getFollowupSettings,saveFollowupSettings} from './followup-repository';
test('service: concurrent persisted settings and foreground reconciliation remain bounded during native stall',async()=>{
 const gate=deferred();const f=await fixture({setNotificationCategoryAsync:()=>gate.promise});
 const initial=await getFollowupSettings(f.db);const messages:string[]=[];
 const save=createSettingsSaver(s=>saveFollowupSettings(f.db,s),()=>{},()=>f.api.reconcileReminders(f.db,[]),s=>messages.push(s));
 await save({...initial,mode:'gentle'});await tick();await save({...initial,mode:'persistent'});
 const foreground=Array.from({length:10},()=>f.api.reconcileReminders(f.db,[]).catch(()=>{}));
 const report=await f.api.notificationDiagnostics(f.db);await Promise.all(foreground);
 assert.equal((await getFollowupSettings(f.db)).mode,'persistent');assert.equal(report.sqlite.settings.mode,'persistent');assert.equal((await listTasks(f.db)).length,1);assert.ok(report.queue.pending<=3);assert.match(messages.at(-1)!,/Settings saved/);
 gate.release();await tick();await tick();assert.equal(f.api.notificationQueueStatus().pending,0);f.sql.close();
});

test('service: a late successful overview signals one refresh but normal read completion does not loop',async()=>{
 const gate=deferred();let slow=true;const f=await fixture({getAllScheduledNotificationsAsync:async()=>{if(slow)await gate.promise;return [];}});let signals=0;
 f.api.subscribeSchedulingChanges(()=>signals++);
 await assert.rejects(f.api.getSchedulingOverview(f.db),/unavailable/);assert.equal(signals,0);assert.equal(f.api.notificationQueueStatus().pendingMutations,0);
 slow=false;gate.release();await tick();assert.equal(signals,1);
 await f.api.getSchedulingOverview(f.db);assert.equal(signals,1);f.sql.close();
});

test('service: Done retry dismisses only reliable matching occurrence identities',async()=>{
 const key='2026-12-08T12:00:00.000Z', next='2026-12-09T12:00:00.000Z';
 const identity={taskId:'persisted',reminderId:'recovery',occurrenceKey:key,policyGeneration:1};
 const notification=(identifier:string,data:any)=>({request:{identifier,content:{data}}});
 let shown=[notification('target',identity),notification('next',{...identity,occurrenceKey:next}),notification('other',{...identity,taskId:'other',reminderId:'other'}),notification('legacy',{taskId:'persisted',reminderId:'recovery'})];
 let reject=true;const dismissed:string[]=[];
 const f=await fixture({getPresentedNotificationsAsync:async()=>shown,dismissNotificationAsync:async(id:string)=>{if(reject)throw Error('controlled presented failure');dismissed.push(id);shown=shown.filter(n=>n.request.identifier!==id);}});
 try{
  await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key) VALUES('recovery','persisted','due','daily','[]','Asia/Kolkata',?,'scheduled',?,?,?)",key,key,key,key);
  await ensureOccurrence(f.db,'recovery',key,key,key);
  const response={actionIdentifier:'done',notification:{request:{identifier:'target',content:{data:identity}}}};
  const result=await f.api.processReminderNotificationResponse(f.db,response,new Date('2026-12-08T13:00:00Z'));
  assert.equal(result.status,'retry');assert.equal((await getOccurrence(f.db,'recovery',key))?.status,'completed');
  reject=false;
  await ensureOccurrence(f.db,'recovery',next,next,key);
  await f.db.runAsync("UPDATE reminders SET occurrence_key = ? WHERE id = 'recovery'",next);
  const retry=await f.api.processReminderNotificationResponse(f.db,response,new Date('2026-12-08T13:00:00Z'));
  assert.equal(retry.status,'already_processed');
  assert.deepEqual(dismissed,['target']);assert.deepEqual(shown.map(n=>n.request.identifier),['next','other','legacy']);
 }finally{f.sql.close();}
});
import {ensureOccurrence,getOccurrence} from './followup-repository';

test('service: read backlog does not label completed reconciliation pending',async()=>{
 const f=await fixture();try{
 await f.api.reconcileReminders(f.db,[]);
 const inspect=f.api.notificationDiagnostics(f.db), overview=f.api.getSchedulingOverview(f.db);
 const report=await inspect;await overview;
 assert.equal(report.queue.pendingMutations,0);
 assert.equal(report.queue.state,'read_pending');assert.equal(report.queue.pendingReads,1);assert.ok(report.queue.queued.every((job:any)=>job.readOnly));
 assert.equal(report.reconciliation?.state,'completed');
 assert.equal(f.api.reconciliationStatus(f.db).state,'completed');
 }finally{f.sql.close();}
});
test('service: reconciliation rejection retains its own error despite queued read',async()=>{
 const f=await fixture({setNotificationCategoryAsync:async()=>{throw Error('specific category rejection');}});
 try{const rejection=assert.rejects(f.api.reconcileReminders(f.db,[]),/specific category rejection/);
 const read=f.api.getSchedulingOverview(f.db);await rejection;await read;
 assert.equal(f.api.reconciliationStatus(f.db).state,'failed');
 assert.match(f.api.reconciliationStatus(f.db).error,/specific category rejection/);
 }finally{f.sql.close();}
});
test('service: timed out reconciliation records actual late settlement independently of reads',async()=>{
 const gate=deferred();const f=await fixture({setNotificationCategoryAsync:()=>gate.promise});
 try{await assert.rejects(f.api.reconcileReminders(f.db,[]),(error:any)=>f.api.isNotificationPending(error));
 assert.equal(f.api.reconciliationStatus(f.db).state,'running');
 gate.release();await tick();await tick();assert.equal(f.api.reconciliationStatus(f.db).state,'completed');
 await f.api.notificationDiagnostics(f.db);assert.equal(f.api.reconciliationStatus(f.db).state,'completed');
 }finally{gate.release();await tick();f.sql.close();}
});

test('V7: reconciliation counters distinguish coalesced triggers and read queue identifiers',async()=>{
 const gate=deferred();const f=await fixture({setNotificationCategoryAsync:()=>gate.promise});
 try{
 const first=f.api.reconcileReminders(f.db,[],'startup').catch(()=>{});await tick();
 const calls=Array.from({length:8},()=>f.api.reconcileReminders(f.db,[],'foreground').catch(()=>{}));
 const reads=f.api.getSchedulingOverview(f.db).catch(()=>{});await Promise.all([first,...calls,reads]);
 const pending=f.api.reconciliationStatus(f.db);assert.equal(pending.metrics.requested,9);assert.equal(pending.metrics.executed,1);assert.equal(pending.metrics.triggers.foreground,8);
 gate.release();await tick();await tick();
 const status=f.api.reconciliationStatus(f.db);assert.equal(status.metrics.executed,2);assert.equal(status.metrics.completed,2);assert.equal(status.metrics.failed,0);assert.ok(status.waitMs>=20);assert.ok(status.durationMs>=0);
 await f.api.notificationDiagnostics(f.db);await f.api.getSchedulingOverview(f.db);
 assert.equal(f.api.reconciliationStatus(f.db).metrics.executed,2);assert.ok(f.api.notificationQueueStatus().generation>2);
 }finally{gate.release();await tick();f.sql.close();}
});

test('V7: real overview proof uses persisted task revision and occurrence projection',async(t)=>{
 // Keep the future-snooze projection independent of the machine's calendar date.
 t.mock.timers.enable({apis:['Date'],now:new Date('2026-12-20T11:00:00.000Z')});
 const f=await fixture();try{
 const key='2026-12-20T12:00:00.000Z',until='2026-12-20T12:15:00.000Z';
 await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key) VALUES('proof','persisted','due','once','[]','device',?,'scheduled',?,?,?)",key,key,key,key);
 await ensureOccurrence(f.db,'proof',key,key,key);
 await f.db.runAsync("UPDATE reminder_occurrences SET snoozed_until=?,next_followup_at=?,notification_kind='snooze' WHERE reminder_id='proof'",until,until);
 const snapshot=await f.api.getSchedulingOverview(f.db),proof=snapshot.verification.persisted;
 const task=(await listTasks(f.db))[0];
 assert.equal(proof.taskRevision,task.revision);assert.equal(proof.reminder.snoozedUntil,until);assert.ok(proof.identity.includes(until));assert.ok(Number.isFinite(Date.parse(proof.verifiedAt)));
 // Metadata is not native scheduling success: an absent request remains absent.
 assert.equal(snapshot.tasks[0].next,null);
 }finally{f.sql.close();}
});

test('V8: clean completed tasks use bounded fresh native reads and no cleanup writes',async()=>{
 let pendingReads=0,presentedReads=0;
 const f=await fixture({getAllScheduledNotificationsAsync:async()=>{pendingReads++;return [];},getPresentedNotificationsAsync:async()=>{presentedReads++;return [];}});
 try{
 for(let i=0;i<20;i++){
 const id='clean'+i;await createTask(f.db,id,{title:id,description:null,category:null,priority:'none',status:'completed',dueAt:null,dueHasTime:false},'2026-12-01T12:00:00Z');
 await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,status,created_at,updated_at) VALUES(?,?,'due','once','[]','device','unscheduled','2026-12-01','2026-12-01')",id,id);
 }
 const before=f.sql.prepare('SELECT * FROM reminders ORDER BY id').all();
 await f.api.reconcileReminders(f.db,[]);
 assert.ok(pendingReads<10,`pending reads scaled with clean history: ${pendingReads}`);assert.ok(presentedReads<=3);
 assert.deepEqual(f.sql.prepare('SELECT * FROM reminders ORDER BY id').all(),before);
 }finally{f.sql.close();}
});
test('V8: clean-task proof is refreshed and reappearing native requests still get cancelled',async()=>{
 let pending:any[]=[],presented:any[]=[];const cancelled:string[]=[],dismissed:string[]=[];
 const f=await fixture({getAllScheduledNotificationsAsync:async()=>pending,getPresentedNotificationsAsync:async()=>presented,cancelScheduledNotificationAsync:async(id:string)=>{cancelled.push(id);pending=pending.filter(r=>r.identifier!==id);},dismissNotificationAsync:async(id:string)=>{dismissed.push(id);presented=presented.filter(n=>n.request.identifier!==id);}});
 try{
 await f.db.runAsync("UPDATE tasks SET status='completed' WHERE id='persisted'");
 await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,status,created_at,updated_at) VALUES('r','persisted','due','once','[]','device','unscheduled','2026-12-01','2026-12-01')");
 await f.api.reconcileReminders(f.db,[]);
 const request={identifier:'legacy',content:{data:{taskId:'persisted',reminderId:'r'}}};pending=[request];presented=[{request:{...request,identifier:'shown'}}];
 await f.api.reconcileReminders(f.db,[]);assert.deepEqual(cancelled,['legacy']);assert.deepEqual(dismissed,['shown']);assert.equal(pending.length,0);assert.equal(presented.length,0);
 // Dirty SQLite scheduling metadata also prevents the no-op shortcut.
 await f.db.runAsync("UPDATE reminders SET next_at='2027-01-01T12:00:00Z',status='scheduled' WHERE id='r'");await f.api.reconcileReminders(f.db,[]);
 assert.equal((await f.db.getFirstAsync("SELECT next_at FROM reminders WHERE id='r'")).next_at,null);
 }finally{f.sql.close();}
});
test('V8: inactive snapshot rejection fails reconciliation rather than declaring cleanup complete',async()=>{
 const f=await fixture({getPresentedNotificationsAsync:async()=>{throw Error('cannot inspect presented');}});
 try{await assert.rejects(f.api.reconcileReminders(f.db,[]),/cannot inspect presented/);assert.equal(f.api.reconciliationStatus(f.db).state,'failed');}finally{f.sql.close();}
});

test('V8: ledger-only unfinished cleanup cannot be skipped for an otherwise clean completed reminder',async()=>{
 const f=await fixture();try{
 await f.db.runAsync("UPDATE tasks SET status='completed' WHERE id='persisted'");
 await f.db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,status,created_at,updated_at) VALUES('r','persisted','due','once','[]','device','unscheduled','2026-12-01','2026-12-01')");
 const {saveNotificationPlan,listNotificationPlans}=req(resolve('src/features/reminders/followup-repository.ts'));
 const future=new Date(Date.now()+86400000).toISOString();
 await saveNotificationPlan(f.db,{identifier:'unfinished',reminderId:'r',taskId:'persisted',occurrenceKey:future,generation:1,kind:'automatic',at:future,state:'failed',policyKey:'test'});
 await f.api.reconcileReminders(f.db,[]);
 assert.equal((await listNotificationPlans(f.db)).find((p:any)=>p.identifier==='unfinished').state,'cancelled');
 }finally{f.sql.close();}
});

test('release: queued assistant Snooze rejects a newer task revision without native scheduling',async()=>{
 const gate=deferred();let scheduled=0;const f=await fixture({setNotificationCategoryAsync:()=>gate.promise,scheduleNotificationAsync:async()=>{scheduled++;return 'unexpected';}});
 try{
  const {saveReminder,getReminder}=await import('./reminder-repository');const {getTask,updateTask}=await import('../tasks/task-repository');
  await saveReminder(f.db,'persisted',{offset:'due',customAt:null,recurrence:'once',weekdays:[]});
  const reminder=(await getReminder(f.db,'persisted'))!,task=(await getTask(f.db,'persisted'))!;
  const blocked=f.api.reconcileReminders(f.db,[]).catch(()=>undefined);await tick();
  const snooze=f.api.snoozeReminder(f.db,task,reminder,'15m',new Date('2026-12-08T11:00:00Z'));
  await updateTask(f.db,task.id,{...task,title:'New user edit'},'2026-12-08T11:01:00Z');gate.release();await blocked;
  assert.equal(await snooze,false);assert.equal(scheduled,0);assert.equal((await getTask(f.db,task.id))?.title,'New user edit');
 }finally{gate.release();f.sql.close();}
});
