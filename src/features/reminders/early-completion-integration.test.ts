import { resolveTaskEdit } from '../assistant/task-edit';
import { executeConfirmedAction } from '../assistant/action-executor';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SQLiteDatabase } from 'expo-sqlite';
import { migrateDatabase } from '../../data/migrations';
import { processAssistantCompletion } from './notification-action-processor';
import { ensureOccurrence, getOccurrence, listOccurrences } from './followup-repository';
import { getReminder } from './reminder-repository';
import { getTask, createTask, updateTask } from '../tasks/task-repository';
import { groupTasks } from '../tasks/task-utils';
import { deterministicTaskAnswer } from '../assistant/task-answers';
import { recoverRecurringOccurrence, type FollowupRequest } from './followup-engine';
function connect(path: string) {
 const sql=new DatabaseSync(path);
 const adapter={
  execAsync:async (query:string)=>{sql.exec(query);},
  runAsync:async(query:string,...args:any[])=>sql.prepare(query).run(...args),
  getFirstAsync:async(query:string,...args:any[])=>sql.prepare(query).get(...args)??null,
  getAllAsync:async(query:string,...args:any[])=>sql.prepare(query).all(...args),
  withExclusiveTransactionAsync:async(fn:any)=>{sql.exec('BEGIN');try{await fn(adapter);sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}}
 };
 return {sql,db:adapter as unknown as SQLiteDatabase};
}
for(const hour of [21,23]) test('Vit D completion, persistence and scheduling at hour '+hour,async()=>{
 const path=join(mkdtempSync(join(tmpdir(),'lifepilot-occurrence-')),'test.db');
 let connection=connect(path);
 let db=connection.db;
 await migrateDatabase(db);
 const due=new Date(2026,10,29,22,53).toISOString(), next=new Date(2026,10,30,22,53).toISOString(), now=new Date(2026,10,29,hour);
 await createTask(db,'vit',{title:'Vit D',dueAt:new Date(2026,10,22,22,53).toISOString(),dueHasTime:true,status:'active',priority:'none',category:null,description:null},now.toISOString());
 await db.runAsync("INSERT INTO reminders (id, task_id, offset, recurrence, weekdays, timezone, next_at, status, created_at, updated_at, occurrence_key) VALUES (?, ?, 'due', 'daily', '[]', 'Asia/Kolkata', ?, 'scheduled', ?, ?, ?)",'r','vit',due,due,due,due);
 await ensureOccurrence(db,'r',due,due,due);
 const requests:FollowupRequest[]=[{identifier:'today',taskId:'vit',reminderId:'r',occurrenceKey:due,generation:1,kind:'initial',at:due,title:'Vit D'}];
 requests.push({identifier:'today-followup',taskId:'vit',reminderId:'r',occurrenceKey:due,generation:1,kind:'automatic',at:new Date(2026,10,29,23,30).toISOString(),title:'Vit D'});
 const native={permissionGranted:async()=>true,pending:async()=>[...requests],schedule:async(r:FollowupRequest)=>{requests.push(r);},cancel:async(id:string)=>{const i=requests.findIndex(r=>r.identifier===id);if(i>=0)requests.splice(i,1);}};
 const initialTask=(await getTask(db,'vit'))!, initialReminder=(await getReminder(db,'vit'))!;
 const completion=resolveTaskEdit('Complete my Vit D task for today.',[initialTask],{vit:initialReminder},now,await listOccurrences(db));
 if(completion?.type!=='proposal'||completion.action.type!=='set_status'||!completion.action.occurrenceKey) assert.fail('Expected a fixed today occurrence');
 await processAssistantCompletion(db,'vit',completion.action.occurrenceKey,native,now);
 assert.equal((await getOccurrence(db,'r',due))?.status,'completed');
 assert.equal((await getReminder(db,'vit'))?.nextAt,next);
 assert.equal(requests.filter(r=>r.occurrenceKey===due).length,0);
 assert.equal(requests.filter(r=>r.occurrenceKey===next && r.kind==='initial').length,1);
 connection.sql.close();
 connection=connect(path);db=connection.db;
 const task=(await getTask(db,'vit'))!, reminder=(await getReminder(db,'vit'))!;
 assert.equal(task.status,'active');
 const occurrences=await listOccurrences(db);
 const repeated=resolveTaskEdit('Complete Vit D task for today',[task],{vit:reminder},now,occurrences);
 assert.equal(repeated?.type,'answer');
 if(repeated?.type==='answer'){
  assert.ok(repeated.message.includes('already completed Vit D for today'));
  assert.ok(repeated.message.includes(new Date(next).toLocaleString()));
 }
 const eventCount=async()=>((await db.getFirstAsync<{count:number}>('SELECT COUNT(*) AS count FROM notification_events'))?.count??0);
 const eventsBefore=await eventCount(), requestsBefore=JSON.stringify(requests);
 for(let i=0;i<2;i++) assert.deepEqual(resolveTaskEdit('I’ve done my Vit D task today',[task],{vit:reminder},now,await listOccurrences(db)),repeated);
 assert.equal(await eventCount(),eventsBefore);
 assert.equal(JSON.stringify(requests),requestsBefore);
 assert.equal((await getOccurrence(db,'r',next))?.status,'pending');

 assert.equal(groupTasks([task],{vit:reminder},now).today.length,0);
 assert.equal(groupTasks([task],{vit:reminder},now).upcoming[0].dueAt,next);
 assert.ok(!deterministicTaskAnswer('What tasks do I have today?',[task],{vit:reminder},now)?.includes('Vit D'));
 await assert.rejects(processAssistantCompletion(db,'vit',due,native,now),/changed/);
 await recoverRecurringOccurrence(db,reminder,task,native,now);
 assert.equal(requests.filter(r=>r.occurrenceKey===next && r.kind==='initial').length,1);
 assert.equal((await getOccurrence(db,'r',next))?.status,'pending');
 // Simulate the persisted pointer left behind by the previous early-completion bug.
 await db.runAsync('UPDATE reminders SET next_at = ?, occurrence_key = ? WHERE id = ?',due,due,'r');
 await recoverRecurringOccurrence(db,(await getReminder(db,'vit'))!,task,native,now);
 assert.equal((await getReminder(db,'vit'))?.nextAt,next);
 assert.equal(requests.filter(r=>r.occurrenceKey===next && r.kind==='initial').length,1);

 connection.sql.close();
});

test('confirmed rescheduling persists the isolated destination and survives reopening SQLite',async()=>{
 const path=join(mkdtempSync(join(tmpdir(),'lifepilot-reschedule-')),'test.db');
 let connection=connect(path);
 await migrateDatabase(connection.db);
 const now=new Date(2026,10,29,12);
 await createTask(connection.db,'john',{title:'Call John in 2 days',dueAt:new Date(2026,10,30,17).toISOString(),dueHasTime:true,status:'active',priority:'none',description:null,category:null},now.toISOString());
 const task=(await getTask(connection.db,'john'))!;
 const response=resolveTaskEdit('Move my Call John in 2 days task to day after tomorrow at 5 PM.',[task],{},now);
 if(response?.type!=='proposal') assert.fail('Expected confirmation');
 await executeConfirmedAction(response.action,{
  tasks:[task],claim:async()=>true,
  saveTask:async(input,id)=>{await updateTask(connection.db,id!,input,now.toISOString());return {taskId:id!,reminderScheduled:null};},
  changeStatus:async()=>assert.fail('Unexpected status change'),
  removeTask:async()=>assert.fail('Unexpected deletion'),
  snooze:async()=>assert.fail('Unexpected snooze'),
 });
 connection.sql.close(); connection=connect(path);
 const saved=(await getTask(connection.db,'john'))!;
 assert.equal(saved.title,task.title);
 assert.equal(saved.dueAt,new Date(2026,11,1,17).toISOString());
 assert.equal(saved.id,task.id);
 connection.sql.close();
});
