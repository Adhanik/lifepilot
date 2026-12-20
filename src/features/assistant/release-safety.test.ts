import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrateDatabase} from '../../data/migrations';
import {createTask, getTask, updateTask, setTaskStatus} from '../tasks/task-repository';
import {addMessage,getConversation,claimMessage,releaseMessageClaim,completeMessage} from './conversation-repository';
import {cloudConsentEnabled,setCloudConsent,onCloudRevoked} from './cloud-consent';
import {executeConfirmedAction} from './action-executor';
const input={title:'Keep this',description:'Private note',category:null,priority:'none' as const,status:'active' as const,dueAt:null,dueHasTime:false};
async function fixture(){
 const sql=new DatabaseSync(':memory:');
 const db:any={execAsync:async(q:string)=>sql.exec(q),runAsync:async(q:string,...a:any[])=>{const result=sql.prepare(q).run(...a);return {...result,lastInsertRowId:Number(result.lastInsertRowid)};},getAllAsync:async(q:string,...a:any[])=>sql.prepare(q).all(...a),getFirstAsync:async(q:string,...a:any[])=>sql.prepare(q).get(...a)??null,withExclusiveTransactionAsync:async(fn:any)=>{sql.exec('BEGIN');try{await fn(db);sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}}};
 await migrateDatabase(db);return{db,sql};
}
test('release: stale task updates and status changes are rejected atomically',async()=>{
 const {db,sql}=await fixture();try{await createTask(db,'t',input,'2026-12-19T00:00:00Z');const old=(await getTask(db,'t'))!;
 await updateTask(db,'t',{...input,title:'New user edit'},'2026-12-19T00:01:00Z',old.revision);
 await assert.rejects(updateTask(db,'t',input,'2026-12-19T00:02:00Z',old.revision),/changed since/);
 await assert.rejects(setTaskStatus(db,'t','completed','2026-12-19T00:02:00Z',old.revision),/changed since/);
 assert.equal((await getTask(db,'t'))?.title,'New user edit');assert.equal((await getTask(db,'t'))?.status,'active');
 }finally{sql.close();}
});
test('release: cloud proposals have durable identities and only one confirmation claim',async()=>{
 const {db,sql}=await fixture();try{const c=await getConversation(db);const id=await addMessage(db,c.id,{role:'assistant',status:'pending',content:'Review',action:{type:'create_task',task:input,reminder:null}});
 let m=(await getConversation(db)).messages[0];assert.equal(m.taskId,`task-${id}`);assert.ok(m.proposalId);
 assert.deepEqual(await Promise.all([claimMessage(db,id),claimMessage(db,id)]),[true,false]);
 await releaseMessageClaim(db,id);assert.equal(await claimMessage(db,id),true);await completeMessage(db,id,m.taskId!);
 assert.equal(await claimMessage(db,id),false);m=(await getConversation(db)).messages[0];assert.equal(m.status,'executed');
 }finally{sql.close();}
});
test('release: proposal execution rejects stale and legacy revisions before claiming',async()=>{
 let claims=0;const task={...input,id:'t',revision:2,createdAt:'',updatedAt:'',completedAt:null,deletedAt:null};
 const services={tasks:[task],requireRevision:true,claim:async()=>{claims++;return true;},saveTask:async()=>({taskId:'t',reminderScheduled:null}),changeStatus:async()=>{},removeTask:async()=>{},snooze:async()=>{}};
 for(const expectedRevision of [undefined,1])await assert.rejects(executeConfirmedAction({type:'update_task',taskId:'t',task:input,reminder:null},{...services,expectedRevision}),/changed since/);
 assert.equal(claims,0);
});
test('release: consent defaults off, persists, revokes in-flight work and preserves task rows',async()=>{
 const {db,sql}=await fixture();try{await createTask(db,'t',input,'2026-12-19T00:00:00Z');const before=await getTask(db,'t');
 assert.equal(await cloudConsentEnabled(db),false);await setCloudConsent(db,true);assert.equal(await cloudConsentEnabled(db),true);
 let revoked=0;const stop=onCloudRevoked(()=>revoked++);await setCloudConsent(db,false);stop();assert.equal(revoked,1);assert.equal(await cloudConsentEnabled(db),false);
 await migrateDatabase(db);assert.deepEqual(await getTask(db,'t'),before);assert.equal(await cloudConsentEnabled(db),false);
 }finally{sql.close();}
});

test('release: assistant Snooze retries retain the original confirmed timestamp and occurrence',async()=>{
 const {prepareSnoozeExecution}=await import('./conversation-repository');
 const {db,sql}=await fixture();try{
 const at='2026-12-19T12:00:00.000Z';await createTask(db,'t',{...input,dueAt:at,dueHasTime:true},at);
 await db.runAsync("INSERT INTO reminders(id,task_id,offset,recurrence,weekdays,timezone,next_at,occurrence_key,status,created_at,updated_at) VALUES('r','t','due','daily','[]','Asia/Kolkata',?,?,'scheduled',?,?)",at,at,at,at);
 const c=await getConversation(db);const id=await addMessage(db,c.id,{role:'assistant',status:'pending',content:'Snooze',expectedRevision:1,action:{type:'snooze',taskId:'t',option:'15m'}});
 const first=await prepareSnoozeExecution(db,id,'t','15m',new Date(at));const retry=await prepareSnoozeExecution(db,id,'t','15m',new Date('2026-12-19T12:04:00Z'));
 assert.equal(first.until,'2026-12-19T12:15:00.000Z');assert.equal(first.occurrenceKey,at);assert.deepEqual(retry,first);
 }finally{sql.close();}
});

test('release: legacy cloud creation gains one persisted retry identity without changing tasks',async()=>{
 const {ensureCreationTaskId}=await import('./conversation-repository');const {db,sql}=await fixture();try{
 const c=await getConversation(db);await db.runAsync("INSERT INTO messages(conversation_id,role,content,status,created_at) VALUES(?,'assistant','Legacy','pending',?)",c.id,'2026-12-19T00:00:00Z');
 const id=Number(sql.prepare('SELECT id FROM messages').get()!.id);const a=await ensureCreationTaskId(db,id);const b=await ensureCreationTaskId(db,id);assert.equal(a,b);assert.equal(a,`task-${id}`);assert.equal(sql.prepare('SELECT count(*) AS n FROM tasks').get()!.n,0);
 }finally{sql.close();}
});
