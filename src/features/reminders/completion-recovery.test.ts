import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createSerialQueue} from './native-notification-timeout';
import {getReminder, enableFollowupScheduling} from './reminder-repository';
import {recoverCompletedOccurrences, recoverRecurringOccurrence} from './followup-engine';
import {DatabaseSync} from 'node:sqlite';
import {migrateDatabase} from '../../data/migrations';
import {createTask,getTask} from '../tasks/task-repository';
import {ensureOccurrence,getOccurrence,saveNotificationPlan,listNotificationPlans} from './followup-repository';
import {processNotificationAction} from './notification-action-processor';
import {recoverFollowupDeliveries, type FollowupRequest} from './followup-engine';
const due='2026-12-12T03:00:00.000Z', now=new Date('2026-12-12T04:00:00.000Z');
const identity={taskId:'task',reminderId:'r',occurrenceKey:due,policyGeneration:1};
async function fixture(recurrence='once', file=':memory:'){
 let sql=new DatabaseSync(file);
 const db:any={execAsync:async(q:string)=>sql.exec(q),runAsync:async(q:string,...a:any[])=>sql.prepare(q).run(...a),getFirstAsync:async(q:string,...a:any[])=>sql.prepare(q).get(...a)??null,getAllAsync:async(q:string,...a:any[])=>sql.prepare(q).all(...a),withExclusiveTransactionAsync:async(fn:any)=>{sql.exec('BEGIN');try{await fn(db);sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}}};
 await migrateDatabase(db);await createTask(db,'task',{title:'Recovery fixture',description:null,category:null,priority:'none',status:'active',dueAt:due,dueHasTime:true},due);
 await db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key) VALUES('r','task','due',?,'[]','Asia/Kolkata',?,'scheduled',?,?,?)",recurrence,due,due,due,due);await ensureOccurrence(db,'r',due,due,due);
 let pending:FollowupRequest[]=[];let failCancel=false;const cancelled:string[]=[];
 const native={now:()=>now,permissionGranted:async()=>true,pending:async()=>pending,schedule:async(r:FollowupRequest)=>{pending=pending.filter(p=>p.identifier!==r.identifier).concat(r);},cancel:async(id:string)=>{if(failCancel)throw Error('controlled cancellation failure');cancelled.push(id);pending=pending.filter(p=>p.identifier!==id);}};
 return {db,get sql(){return sql;},reopen:()=>{sql.close();sql=new DatabaseSync(file);},native,cancelled,setPending:(p:FollowupRequest[])=>{pending=p;},failCancel:(value:boolean)=>{failCancel=value;}};
}
const request=(at='2026-12-12T04:30:00.000Z'):FollowupRequest=>({identifier:'request',taskId:'task',reminderId:'r',occurrenceKey:due,generation:1,kind:'automatic',at,title:'Recovery fixture'});
test('completion: cancellation failure leaves consistent durable task/occurrence and Done retry finishes cleanup',async()=>{
 const f=await fixture();try{f.setPending([request()]);f.failCancel(true);
 await assert.rejects(processNotificationAction(f.db,'response','done',identity,f.native,now),/cancellation/);
 assert.equal((await getOccurrence(f.db,'r',due))?.status,'completed');assert.equal((await getTask(f.db,'task'))?.status,'completed');
 f.failCancel(false);const retry=await processNotificationAction(f.db,'response','done',identity,f.native,now);
 assert.ok(['processed','already_processed'].includes(retry.status));assert.equal((await f.native.pending()).length,0);
 const revision=(await getTask(f.db,'task'))!.revision;await processNotificationAction(f.db,'response','done',identity,f.native,now);assert.equal((await getTask(f.db,'task'))!.revision,revision);
 }finally{f.sql.close();}
});
test('completion: allowance accounting is equivalent before and after elapsed recovery',async()=>{
 const results:any[]=[];
 for(const recoverFirst of [false,true]){const f=await fixture();try{
 await saveNotificationPlan(f.db,{identifier:'elapsed-auto',reminderId:'r',occurrenceKey:due,kind:'automatic',at:'2026-12-12T03:30:00.000Z',state:'scheduled',policyKey:''});
 if(recoverFirst)await recoverFollowupDeliveries(f.db,f.native,now);
 await processNotificationAction(f.db,'response','done',identity,f.native,now);
 const plans=await listNotificationPlans(f.db);results.push({states:plans.map(p=>p.state),used:plans.filter(p=>p.state==='elapsed').length,automatic:(await getOccurrence(f.db,'r',due))?.automaticDelivered});
 }finally{f.sql.close();}}
 assert.deepEqual(results[0],results[1]);assert.equal(results[0].used,1);
});

test('completion: file-backed restart resumes durable cleanup without touching unrelated rows or settings',async()=>{
 const file=join(mkdtempSync(join(tmpdir(),'lifepilot-recovery-')),'test.db');const f=await fixture('once',file);
 try {
  const settings=await f.db.getAllAsync('SELECT * FROM app_settings');
  const other={...request(),identifier:'unrelated',taskId:'other',reminderId:'other'};
  f.setPending([request(),other]);f.failCancel(true);
  await assert.rejects(processNotificationAction(f.db,'restart','done',identity,f.native,now));
  const task=await getTask(f.db,'task');f.reopen();f.failCancel(false);
  await recoverCompletedOccurrences(f.db,f.native,now);
  assert.deepEqual(await getTask(f.db,'task'),task);assert.deepEqual(await f.db.getAllAsync('SELECT * FROM app_settings'),settings);
  assert.deepEqual((await f.native.pending()).map(p=>p.identifier),['unrelated']);
  await recoverCompletedOccurrences(f.db,f.native,now);assert.deepEqual(await getTask(f.db,'task'),task);
 }finally{f.sql.close();}
});
test('completion: caller timeout retains mutation lane; delayed success and repeated Done finish once',async()=>{
 const f=await fixture();const queue=createSerialQueue(20);let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 let started!:()=>void;const entered=new Promise<void>(resolve=>{started=resolve;});const cancel=f.native.cancel;let calls=0;
 f.native.cancel=async id=>{calls++;started();await gate;await cancel(id);};f.setPending([request()]);
 try {
  const first=processNotificationAction(f.db,'slow','done',identity,f.native,now,queue);await entered;
  assert.equal((await first).status,'retry');assert.equal((await getTask(f.db,'task'))?.status,'completed');
  assert.equal(queue.status().pendingMutations,1);
  const retry=processNotificationAction(f.db,'slow','done',identity,f.native,now,queue);
  await new Promise(r=>setTimeout(r,2));assert.equal(calls,1);release();
  assert.equal((await retry).status,'already_processed');assert.equal(calls,1);assert.equal((await f.native.pending()).length,0);
 }finally{release();f.sql.close();}
});
test('completion: native enumeration rejection and presented dismissal rejection are retryable',async()=>{
 const f=await fixture();const pending=f.native.pending;let shown=[{identifier:'shown',...identity}];let rejectDismiss=true;
 const native={...f.native,presented:async()=>shown,dismiss:async(id:string)=>{if(rejectDismiss)throw Error('dismiss rejected');shown=shown.filter(p=>p.identifier!==id);}};
 try{
  native.pending=async()=>{throw Error('read rejected');};
  await assert.rejects(processNotificationAction(f.db,'read','done',identity,native,now),/read rejected/);
  assert.equal((await getTask(f.db,'task'))?.status,'completed');native.pending=pending;
  await assert.rejects(processNotificationAction(f.db,'read','done',identity,native,now),/dismiss rejected/);
  rejectDismiss=false;await processNotificationAction(f.db,'read','done',identity,native,now);assert.equal(shown.length,0);
 }finally{f.sql.close();}
});
test('completion: recurring retry preserves next occurrence and unrelated scheduled/presented notifications',async()=>{
 const f=await fixture('daily');const next='2026-12-13T03:00:00.000Z';
 let shown=[{identifier:'old',...identity},{identifier:'next',...identity,occurrenceKey:next},{identifier:'other',...identity,taskId:'other',reminderId:'other'}];
 const native={...f.native,presented:async()=>shown,dismiss:async(id:string)=>{shown=shown.filter(p=>p.identifier!==id);}};
 try{
  f.setPending([request()]);f.failCancel(true);await assert.rejects(processNotificationAction(f.db,'recurring','done',identity,native,now));
  assert.equal((await getTask(f.db,'task'))?.status,'active');f.failCancel(false);
  await recoverCompletedOccurrences(f.db,native,now);
  const task=(await getTask(f.db,'task'))!;await recoverRecurringOccurrence(f.db,(await getReminder(f.db,'task'))!,task,native,now,async op=>op(),true);
  assert.equal((await getReminder(f.db,'task'))?.occurrenceKey,next);
  f.setPending([{...request(),identifier:'next',occurrenceKey:next,at:next},{...request(),identifier:'other',reminderId:'other'}]);
  await processNotificationAction(f.db,'recurring','done',identity,native,now);
  assert.equal((await getOccurrence(f.db,'r',next))?.status,'pending');assert.equal((await getReminder(f.db,'task'))?.occurrenceKey,next);
  assert.deepEqual((await native.pending()).map(p=>p.identifier),['next','other']);assert.deepEqual(shown.map(p=>p.identifier),['next','other']);
 }finally{f.sql.close();}
});
test('completion: midnight ordering retains old-day elapsed history and cancels only future reservations',async()=>{
 const outcomes:any[]=[];
 for(const recoverFirst of [false,true]){const f=await fixture();const midnight=new Date('2026-12-12T18:31:00.000Z');f.native.now=()=>midnight;
 try{
  for(const [identifier,at,state] of [['history','2026-12-11T18:29:00.000Z','elapsed'],['yesterday','2026-12-12T18:29:00.000Z','scheduled'],['today','2026-12-12T18:30:00.000Z','scheduled'],['future','2026-12-13T18:31:00.000Z','scheduled']] as const)await saveNotificationPlan(f.db,{identifier,at,state,reminderId:'r',occurrenceKey:due,kind:'automatic',policyKey:'original'});
  if(recoverFirst)await recoverFollowupDeliveries(f.db,f.native,midnight);
  await processNotificationAction(f.db,'midnight','done',identity,f.native,midnight);
  const plans=await listNotificationPlans(f.db);outcomes.push(plans);assert.equal(plans.filter(p=>p.state==='elapsed').length,3);assert.equal(plans.find(p=>p.identifier==='future')?.state,'cancelled');
  assert.equal((await getOccurrence(f.db,'r',due))?.automaticDelivered,2);
 }finally{f.sql.close();}}
 assert.deepEqual(outcomes[0],outcomes[1]);
});
test('completion: cancellation crossing scheduled time retains elapsed debit',async()=>{
 const f=await fixture();let clock=now;f.native.now=()=>clock;const cancel=f.native.cancel;
 f.native.cancel=async id=>{clock=new Date('2026-12-12T04:31:00.000Z');await cancel(id);};
 try{f.setPending([request()]);await processNotificationAction(f.db,'cross','done',identity,f.native,now);
 assert.equal((await listNotificationPlans(f.db))[0]?.state,'elapsed');assert.equal((await getOccurrence(f.db,'r',due))?.automaticDelivered,1);
 }finally{f.sql.close();}
});
test('completion: SQLite write failure rolls back task and occurrence together before native cleanup',async()=>{
 const f=await fixture();try{
 f.sql.exec("CREATE TRIGGER reject_completion BEFORE UPDATE OF status ON tasks BEGIN SELECT RAISE(ABORT, 'controlled SQLite failure'); END");f.setPending([request()]);
 await assert.rejects(processNotificationAction(f.db,'transaction','done',identity,f.native,now),/SQLite failure/);
 assert.equal((await getTask(f.db,'task'))?.status,'active');assert.equal((await getOccurrence(f.db,'r',due))?.status,'pending');assert.equal(f.cancelled.length,0);
 }finally{f.sql.close();}
});

test('completion: permanently stalled cancellation keeps lane occupied but completion survives process recovery',async()=>{
 const file=join(mkdtempSync(join(tmpdir(),'lifepilot-stalled-')),'test.db');const f=await fixture('once',file);const queue=createSerialQueue(10);
 try{
  f.setPending([request()]);const stalled={...f.native,cancel:async()=>new Promise<void>(()=>{})};
  assert.equal((await processNotificationAction(f.db,'stalled','done',identity,stalled,now,queue)).status,'retry');
  let entered=false;await queue(async()=>{entered=true;});assert.equal(entered,false);assert.equal(queue.status().pendingMutations,2);
  assert.equal((await getTask(f.db,'task'))?.status,'completed');
  // A fresh process has a new native lane; reopen the same persisted database.
  f.reopen();await recoverCompletedOccurrences(f.db,f.native,now);
  assert.equal((await f.native.pending()).length,0);assert.equal((await getTask(f.db,'task'))?.status,'completed');
 }finally{f.sql.close();}
});
test('completion: cancellation and dismissal resolving without removing requests must fail verification',async()=>{
 const f=await fixture();try{
  f.setPending([request()]);await assert.rejects(processNotificationAction(f.db,'no-op','done',identity,{...f.native,cancel:async()=>{}},now),/not confirmed/);
  f.setPending([]);const native={...f.native,presented:async()=>[{identifier:'shown',...identity}],dismiss:async()=>{}};
  await assert.rejects(processNotificationAction(f.db,'no-op','done',identity,native,now),/cleanup is not confirmed/);
  assert.equal((await getTask(f.db,'task'))?.status,'completed');
 }finally{f.sql.close();}
});
test('completion: claimed old Done cannot complete an intentionally reopened occurrence',async()=>{
 const f=await fixture();try{
  await processNotificationAction(f.db,'old','done',identity,f.native,now);
  await f.db.runAsync("UPDATE tasks SET status='active',completed_at=NULL WHERE id='task'");
  await f.db.runAsync("UPDATE reminder_occurrences SET status='pending',completed_at=NULL WHERE reminder_id='r'");
  assert.equal((await processNotificationAction(f.db,'old','done',identity,f.native,now)).status,'already_processed');
  assert.equal((await getTask(f.db,'task'))?.status,'active');assert.equal((await getOccurrence(f.db,'r',due))?.status,'pending');
 }finally{f.sql.close();}
});

test('completion: startup and retry do not overwrite a newer explicit active task edit',async()=>{
 const f=await fixture();try{
  await processNotificationAction(f.db,'reopened','done',identity,f.native,now);
  await f.db.runAsync("UPDATE tasks SET status='active',completed_at=NULL,updated_at=? WHERE id='task'",'2026-12-12T05:00:00.000Z');
  const reopened=await getTask(f.db,'task');
  await recoverCompletedOccurrences(f.db,f.native,now);
  await processNotificationAction(f.db,'reopened','done',identity,f.native,now);
  assert.deepEqual(await getTask(f.db,'task'),reopened);
 }finally{f.sql.close();}
});
