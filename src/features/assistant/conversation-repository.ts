import { getReminder } from '../reminders/reminder-repository';
import { snoozeTarget } from '../reminders/reminder-model';
import { getTask } from '../tasks/task-repository';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { AssistantAction } from './assistant-schema';
import type { PendingIntent } from './pending-intent';
import type { TaskDraft } from './task-draft';
export type Message = { id: number; role: 'user' | 'assistant'; content: string; action?: AssistantAction; draft?: TaskDraft; undone?: boolean; status: 'complete' | 'pending' | 'cancelled' | 'executed'; createdAt: string; proposalId?: string; taskId?: string; expectedRevision?: number };
type Row = { id: number; role: 'user' | 'assistant'; content: string; proposal_json: string | null; draft_json: string | null; undone: number; status: Message['status']; created_at: string; proposal_id: string | null; task_id: string | null; expected_revision: number | null };
function map(row: Row): Message { return { expectedRevision: row.expected_revision ?? undefined, id: row.id, role: row.role, content: row.content, status: row.status, createdAt: row.created_at, proposalId: row.proposal_id ?? undefined, taskId: row.task_id ?? undefined, undone: row.undone === 1, action: row.proposal_json ? JSON.parse(row.proposal_json) : undefined, draft: row.draft_json ? JSON.parse(row.draft_json) : undefined }; }
export async function getConversation(db: SQLiteDatabase, conversationId?: string): Promise<{ id: string; messages: Message[] }> {
  let row = await db.getFirstAsync<{ id: string }>(conversationId ? 'SELECT id FROM conversations WHERE id = ?' : 'SELECT id FROM conversations ORDER BY updated_at DESC LIMIT 1', ...(conversationId ? [conversationId] : []));
  if (!row) { const id = `c-${Date.now()}`; const now = new Date().toISOString(); await db.runAsync('INSERT INTO conversations (id, created_at, updated_at) VALUES (?, ?, ?)', id, now, now); row = { id }; }
  return { id: row.id, messages: (await db.getAllAsync<Row>('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id', row.id)).map(map) };
}
export async function addMessage(db: SQLiteDatabase, conversationId: string, message: Omit<Message, 'id' | 'createdAt'>): Promise<number> {
  const now = new Date().toISOString();
  let messageId=0;
  await db.withExclusiveTransactionAsync(async tx=>{
    const result = await tx.runAsync('INSERT INTO messages (conversation_id, role, content, proposal_json, draft_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', conversationId, message.role, message.content, message.action ? JSON.stringify(message.action) : null, message.draft ? JSON.stringify(message.draft) : null, message.status, now);
    messageId=result.lastInsertRowId;
    if(message.action){
      const target=message.action.type==='create_task'?message.action.linkedTaskId:message.action.taskId;
      // Callers pass the revision used to interpret a request, never a provider-supplied revision.
      const revision=message.expectedRevision;
      await tx.runAsync('UPDATE messages SET proposal_id = ?, task_id = ?, expected_revision = ? WHERE id = ?',`p-${messageId}`,message.action.type==='create_task'?`task-${messageId}`:target??null,revision??null,messageId);
    }
    await tx.runAsync('UPDATE conversations SET updated_at = ? WHERE id = ?', now, conversationId);
  });
  return messageId;
}
export async function setMessageStatus(db: SQLiteDatabase, id: number, status: Message['status']) { await db.runAsync('UPDATE messages SET status = ? WHERE id = ?', status, id); }
// A session-scoped claim prevents simultaneous confirmations across mounted screens.
// After process restart, stable create IDs and revision checks make retries safe.
const executionSession=`${Date.now()}-${Math.random().toString(36).slice(2)}`;
export async function claimMessage(db:SQLiteDatabase,id:number):Promise<boolean>{
 const result=await db.runAsync("UPDATE messages SET execution_token = ? WHERE id = ? AND status IN ('pending','complete') AND (execution_token IS NULL OR execution_token != ?)",executionSession,id,executionSession);return result.changes===1;
}
export async function releaseMessageClaim(db:SQLiteDatabase,id:number){await db.runAsync('UPDATE messages SET execution_token = NULL WHERE id = ? AND execution_token = ?',id,executionSession);}
export async function saveDraftProposal(db: SQLiteDatabase, id: number, action: AssistantAction, taskId: string) { await db.runAsync("UPDATE messages SET proposal_json = ?, task_id = ? WHERE id = ? AND status = 'pending'", JSON.stringify(action), taskId, id); }
export async function completeMessage(db: SQLiteDatabase, id: number, taskId: string) { await db.runAsync("UPDATE messages SET task_id = ?, status = 'executed', draft_json = NULL WHERE id = ? AND status IN ('pending', 'complete')", taskId, id); }
export async function cancelMessage(db: SQLiteDatabase, id: number) { await setMessageStatus(db, id, 'cancelled'); }
export async function getPendingIntent(db: SQLiteDatabase, conversationId: string): Promise<PendingIntent | null> { const row = await db.getFirstAsync<{ pending_intent_json: string | null }>('SELECT pending_intent_json FROM conversations WHERE id = ?', conversationId); return row?.pending_intent_json ? JSON.parse(row.pending_intent_json) : null; }
export async function savePendingIntent(db: SQLiteDatabase, conversationId: string, intent: PendingIntent | null) { await db.runAsync('UPDATE conversations SET pending_intent_json = ? WHERE id = ?', intent ? JSON.stringify(intent) : null, conversationId); }
export async function getTaskDraft(db: SQLiteDatabase, conversationId: string): Promise<TaskDraft | null> { const row = await db.getFirstAsync<{ pending_intent_json: string | null }>('SELECT pending_intent_json FROM conversations WHERE id = ?', conversationId); return row?.pending_intent_json ? JSON.parse(row.pending_intent_json) : null; }
export async function saveTaskDraft(db: SQLiteDatabase, conversationId: string, draft: TaskDraft | null) { await db.runAsync('UPDATE conversations SET pending_intent_json = ? WHERE id = ?', draft ? JSON.stringify(draft) : null, conversationId); }
export async function getMessageByProposal(db: SQLiteDatabase, proposalId: string): Promise<Message | null> { const row = await db.getFirstAsync<Row>('SELECT * FROM messages WHERE proposal_id = ?', proposalId); return row ? map(row) : null; }
export async function updateProposal(db: SQLiteDatabase, proposalId: string, action: AssistantAction, content: string, taskId?: string) { await db.runAsync('UPDATE messages SET proposal_json = ?, content = ?, task_id = ? WHERE proposal_id = ?', JSON.stringify(action), content, taskId ?? null, proposalId); }
export async function clearConversations(db: SQLiteDatabase) { await db.runAsync('DELETE FROM conversations'); }

// Store a retry target in local proposal JSON, never accept it from provider output.
export async function prepareSnoozeExecution(db: SQLiteDatabase, id: number, taskId: string, option: '15m'|'1h'|'tomorrow', now = new Date()) {
  let execution!: { until: string; occurrenceKey: string; revision: number };
  await db.withExclusiveTransactionAsync(async tx=>{
    const row=await tx.getFirstAsync<{proposal_json:string}>('SELECT proposal_json FROM messages WHERE id = ?',id);
    if(!row)throw new Error('This proposal is no longer available.');
    const proposal=JSON.parse(row.proposal_json);
    if(proposal._execution){execution=proposal._execution;return;}
    const task=await getTask(tx,taskId);
    const reminder=await getReminder(tx,taskId);
    const key=reminder?.occurrenceKey ?? task?.dueAt;
    if(!task||!reminder||!key)throw new Error('This reminder cannot be identified. Please open the task.');
    execution={until:snoozeTarget(option,now).toISOString(),occurrenceKey:key,revision:task.revision};
    await tx.runAsync('UPDATE messages SET proposal_json = ? WHERE id = ?',JSON.stringify({...proposal,_execution:execution}),id);
  });
  return execution;
}

export async function ensureCreationTaskId(db:SQLiteDatabase,id:number):Promise<string>{
  await db.runAsync("UPDATE messages SET task_id = COALESCE(task_id, ?), proposal_id = COALESCE(proposal_id, ?) WHERE id = ? AND status IN ('pending','complete')",`task-${id}`,`p-${id}`,id);
  const row=await db.getFirstAsync<{task_id:string|null}>('SELECT task_id FROM messages WHERE id = ?',id);
  if(!row?.task_id)throw new Error('This proposal is no longer available.');
  return row.task_id;
}
