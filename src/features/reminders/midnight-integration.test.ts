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


import { saveFollowupSettings, listNotificationPlans } from './followup-repository';
import { defaultFollowupSettings } from './followup-policy';
import { setFollowupTestEnabled } from './development-followup';
const midnightNow=new Date('2026-12-06T18:29:00Z');
const settings={...defaultFollowupSettings,mode:'persistent' as const,dailyNotificationLimit:10,quietHours:{start:'09:00',end:'11:00',timezone:'Asia/Kolkata'}};
async function many(){ const f=await fixture();await saveFollowupSettings(f.db,settings);
 for(let n=0;n<30;n++){const id='old-'+n;await createTask(f.db,id,{title:id,description:null,category:null,priority:'none',status:'active',dueAt:due,dueHasTime:true},due);await f.db.runAsync("INSERT INTO reminders (id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key) VALUES (?,?,'due','once','[]','Asia/Kolkata',?,'scheduled',?,?,?)",'r-'+id,id,due,due,due,due);}
 return f; }
const localDay=(at:string)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(at));
test('midnight: strict admission with 32 overdue tasks never overschedules at any native call',async()=>{
 const f=await many();(globalThis as any).__DEV__=true;setFollowupTestEnabled(true);
 try { const original=f.native.schedule;let excess=0;
 f.native.schedule=async r=>{await original(r);const counts=new Map<string,number>();for(const a of f.requests.filter(r=>r.kind==='automatic'))counts.set(localDay(a.at),(counts.get(localDay(a.at))??0)+1);excess=Math.max(excess,...counts.values());};
 for(const id of ['water','other-water',...Array.from({length:30},(_,n)=>'old-'+n)]) await reconcileFollowupWithAdapter(f.db,(await getReminder(f.db,id))!,(await getTask(f.db,id))!,f.native,midnightNow);
 assert.ok(excess<=10,`native queue temporarily reached ${excess} with limit 10`);
 const perDay=new Map<string,number>();for(const a of f.requests.filter(r=>r.kind==='automatic'))perDay.set(localDay(a.at),(perDay.get(localDay(a.at))??0)+1);
 assert.ok([...perDay.values()].every(n=>n<=2),'old-task collective cap is two per day');
 const times=f.requests.filter(r=>r.kind==='automatic').map(r=>Date.parse(r.at)).sort((a,b)=>a-b);for(let n=1;n<times.length;n++)assert.ok(times[n]-times[n-1]>=15000);
 }finally{setFollowupTestEnabled(false);delete (globalThis as any).__DEV__;f.sql.close();}
});

import { recoverFollowupDeliveries, globalReconciliationFailure } from './followup-engine';
import { schedulingOverview } from './followup-presentation';
import { planGlobalFollowups } from './global-followup-plan';
async function add(f:Awaited<ReturnType<typeof fixture>>,id:string,at:string,mode:string|null=null){
 await createTask(f.db,id,{title:id,description:null,category:null,priority:'none',status:'active',dueAt:at,dueHasTime:true},at);
 await f.db.runAsync("INSERT INTO reminders (id,task_id,offset,recurrence,weekdays,timezone,next_at,status,created_at,updated_at,occurrence_key,followup_mode) VALUES (?,?,'due','once','[]','Asia/Kolkata',?,'scheduled',?,?,?,?)",'r-'+id,id,at,at,at,at,mode);
}
async function run(f:Awaited<ReturnType<typeof fixture>>,now=midnightNow,id='water') {return reconcileFollowupWithAdapter(f.db,(await getReminder(f.db,id))!,(await getTask(f.db,id))!,f.native,now);}
function budgetGuard(f:Awaited<ReturnType<typeof fixture>>,limit:number){const schedule=f.native.schedule;f.native.schedule=async r=>{
 const plans=await listNotificationPlans(f.db);const d=localDay(r.at);const used=plans.filter(p=>p.kind==='automatic'&&p.state==='elapsed'&&localDay(p.at)===d).length;
 const pending=f.requests.filter(p=>p.kind==='automatic'&&localDay(p.at)===d&&p.identifier!==r.identifier).length;
 if(r.kind==='automatic')assert.ok(used+pending+1<=limit,`admission ${used}+${pending}+1 > ${limit}`);
 assert.ok(plans.some(p=>p.identifier===r.identifier&&['planned','scheduled'].includes(p.state)),'durable reservation must precede native call');
 await schedule(r);
};}
test('midnight: fresh first follow-up wins over 32 old tasks; normal spacing and old 20% share',async()=>{
 const f=await many();try{await add(f,'new','2026-12-06T18:35:00.000Z');budgetGuard(f,10);await run(f);
 const fresh=f.requests.filter(r=>r.taskId==='new');assert.ok(fresh.some(r=>r.kind==='initial'&&r.at==='2026-12-06T18:35:00.000Z'));assert.ok(fresh.some(r=>r.kind==='automatic'&&r.at==='2026-12-06T19:05:00.000Z'));
 const auto=f.requests.filter(r=>r.kind==='automatic').sort((a,b)=>a.at.localeCompare(b.at));for(let i=1;i<auto.length;i++)assert.ok(Date.parse(auto[i].at)-Date.parse(auto[i-1].at)>=300000);
 const old=auto.filter(r=>r.taskId!=='new');const groups=new Map<string,number>();for(const r of old)groups.set(localDay(r.at),(groups.get(localDay(r.at))??0)+1);assert.ok([...groups.values()].every(n=>n<=2));
 const ids=old.map(r=>r.reminderId);assert.ok(new Set(ids).size>=Math.min(4,ids.length),'rotate among equally eligible old tasks');
 }finally{f.sql.close();}
});
test('midnight: 32 simultaneous initials are independent of automatic budget',async()=>{
 const f=await many();try{const at='2026-12-06T18:40:00.000Z';await f.db.runAsync('UPDATE tasks SET due_at=?',at);await f.db.runAsync('UPDATE reminders SET next_at=?,occurrence_key=?',at,at);budgetGuard(f,10);await run(f);
 assert.equal(f.requests.filter(r=>r.kind==='initial'&&r.at===at).length,32);assert.ok(f.requests.length<=48);
 }finally{f.sql.close();}
});
test('midnight: future reservations survive SQLite reopen and repeated reconciliation without duplicate slots',async()=>{
 const f=await many();try{budgetGuard(f,10);await run(f);const original=f.requests.map(r=>({id:r.identifier,at:r.at})).sort((a,b)=>a.id.localeCompare(b.id));
 f.sql.close();const reopened=connect(f.path);f.db=reopened.db;try{for(let i=0;i<3;i++)await reconcileFollowupWithAdapter(reopened.db,(await getReminder(reopened.db,'water'))!,(await getTask(reopened.db,'water'))!,f.native,midnightNow);
 assert.deepEqual(f.requests.map(r=>({id:r.identifier,at:r.at})).sort((a,b)=>a.id.localeCompare(b.id)),original);
 }finally{reopened.sql.close();}
 }finally{if(f.sql.isOpen)f.sql.close();}
});
test('midnight: lower limit below elapsed history cancels future automatic requests without resetting history; snooze survives',async()=>{
 const f=await fixture();try{await saveFollowupSettings(f.db,settings);await run(f,new Date(due));
 const timestamp=new Date(Date.parse(due)+3600000).toISOString();for(let i=0;i<11;i++)await f.db.runAsync("INSERT INTO notification_requests(identifier,reminder_id,occurrence_key,kind,scheduled_at,state,policy_key) VALUES (?,?,?,'automatic',?,'elapsed','history')",'spent-'+i,'r-water',due,timestamp);
 await run(f,new Date(Date.parse(timestamp)+1000));assert.equal(f.requests.filter(r=>r.kind==='automatic'&&localDay(r.at)===localDay(timestamp)).length,0);assert.equal((await listNotificationPlans(f.db)).filter(p=>p.identifier.startsWith('spent-')&&p.state==='elapsed').length,11);
 const action=await processNotificationAction(f.db,'snooze-exhausted','snooze15',f.identity,f.native,new Date(Date.parse(timestamp)+1000));assert.equal(action.scheduled,true);assert.equal(f.requests.filter(r=>r.kind==='snooze').length,1);
 await saveFollowupSettings(f.db,{...settings,dailyNotificationLimit:15});await run(f,new Date(Date.parse(timestamp)+2000));assert.ok(f.requests.filter(r=>r.kind==='automatic'&&localDay(r.at)===localDay(timestamp)).length<=4);
 }finally{f.sql.close();}
});
test('midnight: Gentle and exhausted Balanced are never revived by an older-task allowance',async()=>{
 const f=await fixture();try{await saveFollowupSettings(f.db,settings);await f.db.runAsync("UPDATE reminders SET followup_mode='gentle' WHERE task_id='water'");await f.db.runAsync("UPDATE reminders SET followup_mode='balanced' WHERE task_id='other-water'");await f.db.runAsync("UPDATE reminder_occurrences SET auto_followups_delivered=1 WHERE reminder_id='r-other-water'");await run(f);assert.equal(f.requests.length,0);
 }finally{f.sql.close();}
});
test('midnight: acceleration reset removes accelerated requests and preserves normal spacing after verified cancellation',async()=>{
 const f=await fixture();(globalThis as any).__DEV__=true;
 try{await saveFollowupSettings(f.db,{...settings,persistentIntervalMinutes:120});const at=new Date(Date.parse(due)-60000);setFollowupTestEnabled(true);await run(f,at);const accelerated=f.requests.filter(r=>r.kind==='automatic').map(r=>r.at);setFollowupTestEnabled(false);await run(f,at);
 assert.equal(globalReconciliationFailure(f.db),null);const normal=f.requests.filter(r=>r.kind==='automatic').sort((a,b)=>a.at.localeCompare(b.at));assert.equal(Date.parse(normal[0].at)-Date.parse(due),1800000);for(let i=1;i<normal.length;i++)assert.ok(Date.parse(normal[i].at)-Date.parse(normal[i-1].at)>=300000);
 assert.ok(accelerated.some(time=>!normal.some(r=>r.at===time)));
 }finally{setFollowupTestEnabled(false);delete (globalThis as any).__DEV__;f.sql.close();}
});
test('midnight: unconfirmed cancellation prevents capacity reuse and successful reconciliation',async()=>{
 const f=await fixture();try{await saveFollowupSettings(f.db,settings);const at=new Date(Date.parse(due)-60000);await run(f,at);const prior=JSON.stringify(f.requests);let scheduled=0;const schedule=f.native.schedule;f.native.schedule=async r=>{scheduled++;await schedule(r);};f.native.cancel=async()=>{};
 await saveFollowupSettings(f.db,{...settings,dailyNotificationLimit:1});assert.equal(await run(f,at),false);assert.equal(scheduled,0);assert.equal(JSON.stringify(f.requests),prior);assert.match(globalReconciliationFailure(f.db)!,/cancellation/);
 }finally{f.sql.close();}
});
test('midnight: orphan and stale native requests are cancelled, missing ledger entries adopted, dropped requests restored once',async()=>{
 const f=await fixture();try{await saveFollowupSettings(f.db,settings);const at=new Date(Date.parse(due)-60000);await run(f,at);const valid={...f.requests[0]};await f.db.runAsync('DELETE FROM notification_requests WHERE identifier=?',valid.identifier);f.requests.push({...valid,identifier:'followup:orphan',reminderId:'missing'});f.requests.push({...valid,identifier:'followup:stale',generation:99});f.requests.splice(f.requests.findIndex(r=>r.kind==='automatic'),1);
 await run(f,at);await run(f,at);assert.ok(!f.requests.some(r=>['followup:orphan','followup:stale'].includes(r.identifier)));assert.equal(new Set(f.requests.map(r=>r.identifier)).size,f.requests.length);const plans=await listNotificationPlans(f.db);assert.ok(f.requests.every(r=>plans.some(p=>p.identifier===r.identifier&&p.state==='scheduled'&&p.at===r.at)));
 }finally{f.sql.close();}
});
test('midnight: normal quiet-end spacing and destination-day budgets apply together',async()=>{
 const f=await many();try{await saveFollowupSettings(f.db,{...settings,quietHours:{start:'22:00',end:'08:00',timezone:'Asia/Kolkata'}});await add(f,'new','2026-12-06T18:35:00.000Z');budgetGuard(f,10);await run(f);
 const auto=f.requests.filter(r=>r.kind==='automatic').sort((a,b)=>a.at.localeCompare(b.at));assert.ok(auto.every(r=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',hourCycle:'h23'}).format(new Date(r.at))>='08'));for(let i=1;i<auto.length;i++)assert.ok(Date.parse(auto[i].at)-Date.parse(auto[i-1].at)>=300000);
 }finally{f.sql.close();}
});
test('midnight: slow native work cannot force expired automatic reservations into one-second catch-up',async()=>{
 const f=await fixture();try{await saveFollowupSettings(f.db,settings);const at=new Date(Date.parse(due)-60000);(f.native as any).now=()=>new Date(Date.parse(due)+3*86400000);await run(f,at);assert.equal(f.requests.filter(r=>r.kind==='automatic').length,0);assert.equal(f.requests.filter(r=>r.kind==='initial').length,2);assert.ok(globalReconciliationFailure(f.db));
 }finally{f.sql.close();}
});
test('midnight: native-only and failed-state inconsistencies are visible even when old unverified count was zero',()=>{
 const next='2026-12-06T19:00:00.000Z';const r={identifier:'orphan',reminderId:'r',taskId:'t',occurrenceKey:due,generation:1,kind:'automatic' as const,at:next,title:'old'};
 const result=schedulingOverview([],[],[],[r],settings,true,new Date('2026-12-06T18:31:00Z'));assert.deepEqual(result.inconsistencies.nativeOnly,['orphan']);assert.deepEqual(result.inconsistencies.stale,['orphan']);assert.equal(result.reserved,1);
});

import { nextLocalDayStart } from './followup-policy';
test('midnight: calendar boundaries include year rollover, half-hour zones and DST',()=>{
 assert.equal(nextLocalDayStart(new Date('2026-12-31T18:29:00Z'),'Asia/Kolkata').toISOString(),'2026-12-31T18:30:00.000Z');
 assert.equal(nextLocalDayStart(new Date('2026-03-08T05:00:00Z'),'America/New_York').toISOString(),'2026-03-09T04:00:00.000Z');
 assert.equal(nextLocalDayStart(new Date('2026-11-01T04:00:00Z'),'America/New_York').toISOString(),'2026-11-02T05:00:00.000Z');
});
test('midnight: timezone change re-budgets future reservations without duplicates or counter resets',async()=>{
 const f=await many();try{await run(f);await saveFollowupSettings(f.db,{...settings,quietHours:{...settings.quietHours,timezone:'America/New_York'}});await run(f);
 const count=new Map<string,number>();for(const r of f.requests.filter(r=>r.kind==='automatic')){const d=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'}).format(new Date(r.at));count.set(d,(count.get(d)??0)+1);}assert.ok([...count.values()].every(n=>n<=2));assert.equal(new Set(f.requests.map(r=>r.identifier)).size,f.requests.length);
 }finally{f.sql.close();}
});
test('midnight: deterministic plan is independent of task input order',async()=>{
 const f=await many();try{const {listReminders}=await import('./reminder-repository');const {listTasks}=await import('../tasks/task-repository');const reminders=await listReminders(f.db),tasks=await listTasks(f.db);const items=[];
 for(const r of reminders)items.push({reminder:r,task:tasks.find(t=>t.id===r.taskId)!,occurrence:await ensureOccurrence(f.db,r.id,r.occurrenceKey!,r.occurrenceKey!,midnightNow.toISOString())});
 const a=planGlobalFollowups([...items],[],[],settings,midnightNow,false,48),b=planGlobalFollowups([...items].reverse(),[],[],settings,midnightNow,false,48);assert.deepEqual(a,b);
 }finally{f.sql.close();}
});

test('midnight: cancellation crossing a due time charges the attempt before replacement admission',async()=>{
 const f=await fixture();try{await saveFollowupSettings(f.db,settings);const before=new Date(Date.parse(due)-60000);await run(f,before);const old=f.requests.find(r=>r.kind==='automatic')!;
 let current=before;const cancel=f.native.cancel;f.native.cancel=async id=>{current=new Date(Date.parse(old.at)+1000);f.requests.splice(0,f.requests.length,...f.requests.filter(r=>Date.parse(r.at)>current.getTime()));await cancel(id);};(f.native as any).now=()=>current;
 await saveFollowupSettings(f.db,{...settings,dailyNotificationLimit:1});let created=0;const schedule=f.native.schedule;f.native.schedule=async r=>{created++;await schedule(r);};
 assert.equal(await run(f,before),false);assert.equal(created,0);assert.ok((await listNotificationPlans(f.db)).some(p=>p.identifier===old.identifier&&p.state==='elapsed'));assert.match(globalReconciliationFailure(f.db)!,/elapsed during cancellation/);
 }finally{f.sql.close();}
});
test('midnight: disabled reminder stays disabled during global reconciliation',async()=>{
 const f=await fixture();try{await f.db.runAsync("UPDATE reminders SET status='disabled' WHERE id='r-water'");await run(f,new Date(Date.parse(due)-60000));assert.equal((await getReminder(f.db,'water'))!.status,'disabled');assert.equal(f.requests.filter(r=>r.taskId==='water').length,0);
 }finally{f.sql.close();}
});

test('midnight: becoming older than 24 hours does not grant another attempt after a recent attempt on that same day',async()=>{
 const f=await fixture();try{await saveFollowupSettings(f.db,{...settings,dailyNotificationLimit:30});const original='2026-12-06T00:00:00.000Z',spent='2026-12-06T23:50:00.000Z',now=new Date('2026-12-07T00:01:00.000Z');await add(f,'age-boundary',original);
 await f.db.runAsync("INSERT INTO notification_requests(identifier,reminder_id,occurrence_key,kind,scheduled_at,state,policy_key) VALUES ('age-spent','r-age-boundary',?,'automatic',?,'elapsed','history')",original,spent);
 await run(f,now);assert.equal(f.requests.filter(r=>r.taskId==='age-boundary'&&r.kind==='automatic'&&localDay(r.at)===localDay(spent)).length,0);
 }finally{f.sql.close();}
});

test('midnight: full essential capacity preserves 48 existing initials instead of evicting one for a new task',async()=>{
 const f=await many();try{await saveFollowupSettings(f.db,{...settings,mode:'gentle'});const at='2026-12-06T19:00:00.000Z';await f.db.runAsync('UPDATE tasks SET due_at=?',at);await f.db.runAsync('UPDATE reminders SET next_at=?,occurrence_key=?',at,at);for(let n=0;n<16;n++)await add(f,'essential-'+n,at,'gentle');await run(f);assert.equal(f.requests.length,48);const original=f.requests.map(r=>r.identifier).sort();await add(f,'one-more','2026-12-06T18:40:00.000Z','gentle');assert.equal(await run(f,midnightNow,'one-more'),false);assert.deepEqual(f.requests.map(r=>r.identifier).sort(),original);assert.ok(globalReconciliationFailure(f.db));
 }finally{f.sql.close();}
});

test('release: seven unattended days preserve unfinished recurring occurrence; reopen refills bounded horizon without backlog burst',async()=>{
 const f=await fixture();try{
  await saveFollowupSettings(f.db,{...settings,dailyNotificationLimit:5});
  const start=new Date(Date.parse(due)-5*60000);
  await run(f,start);
  const initialRequests=[...f.requests];assert.ok(initialRequests.some(r=>r.kind==='initial'));
  assert.ok(initialRequests.filter(r=>r.kind==='automatic').every(r=>Date.parse(r.at)<=start.getTime()+48*3600000));
  const before=(await getTask(f.db,'water'))!;
  // Simulate native requests leaving the queue while JS is absent; this is not delivery proof.
  const reopen=new Date(start.getTime()+7*86400000);
  f.requests.splice(0,f.requests.length,...f.requests.filter(r=>Date.parse(r.at)>reopen.getTime()));
  assert.equal(f.requests.length,0);
  await recoverFollowupDeliveries(f.db,f.native,reopen);
  const reminder=(await getReminder(f.db,'water'))!;
  await recoverRecurringOccurrence(f.db,reminder,before,f.native,reopen);
  await run(f,reopen);
  assert.equal((await getTask(f.db,'water'))?.status,'active');
  assert.equal((await getReminder(f.db,'water'))?.occurrenceKey,due);
  assert.equal((await getOccurrence(f.db,'r-water',due))?.status,'pending');
  const times=f.requests.filter(r=>r.kind==='automatic').map(r=>Date.parse(r.at)).sort((a,b)=>a-b);
  assert.ok(times.every(at=>at>reopen.getTime()&&at<=reopen.getTime()+48*3600000));
  for(let n=1;n<times.length;n++)assert.ok(times[n]-times[n-1]>=5*60000);
  assert.equal(new Set(f.requests.map(r=>r.identifier)).size,f.requests.length);
  assert.ok((await listNotificationPlans(f.db)).some(p=>p.state==='elapsed'));
 }finally{f.sql.close();}
});
