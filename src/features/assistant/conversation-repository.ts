import type { SQLiteDatabase } from 'expo-sqlite';
import type { AssistantAction } from './assistant-schema';
import type { PendingIntent } from './pending-intent';
import type { TaskDraft } from './task-draft';
export type Message = { id: number; role: 'user' | 'assistant'; content: string; action?: AssistantAction; status: 'complete' | 'pending' | 'cancelled' | 'executed'; createdAt: string; proposalId?: string; taskId?: string };
type Row = { id: number; role: 'user' | 'assistant'; content: string; proposal_json: string | null; status: Message['status']; created_at: string; proposal_id: string | null; task_id: string | null };
function map(row: Row): Message { return { id: row.id, role: row.role, content: row.content, status: row.status, createdAt: row.created_at, proposalId: row.proposal_id ?? undefined, taskId: row.task_id ?? undefined, action: row.proposal_json ? JSON.parse(row.proposal_json) : undefined }; }
export async function getConversation(db: SQLiteDatabase, conversationId?: string): Promise<{ id: string; messages: Message[] }> {
  let row = await db.getFirstAsync<{ id: string }>(conversationId ? 'SELECT id FROM conversations WHERE id = ?' : 'SELECT id FROM conversations ORDER BY updated_at DESC LIMIT 1', ...(conversationId ? [conversationId] : []));
  if (!row) { const id = `c-${Date.now()}`; const now = new Date().toISOString(); await db.runAsync('INSERT INTO conversations (id, created_at, updated_at) VALUES (?, ?, ?)', id, now, now); row = { id }; }
  return { id: row.id, messages: (await db.getAllAsync<Row>('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id', row.id)).map(map) };
}
export async function addMessage(db: SQLiteDatabase, conversationId: string, message: Omit<Message, 'id' | 'createdAt'>): Promise<number> {
  const now = new Date().toISOString();
  const result = await db.runAsync('INSERT INTO messages (conversation_id, role, content, proposal_json, status, created_at) VALUES (?, ?, ?, ?, ?, ?)', conversationId, message.role, message.content, message.action ? JSON.stringify(message.action) : null, message.status, now);
  await db.runAsync('UPDATE conversations SET updated_at = ? WHERE id = ?', now, conversationId);
  return result.lastInsertRowId;
}
export async function setMessageStatus(db: SQLiteDatabase, id: number, status: Message['status']) { await db.runAsync('UPDATE messages SET status = ? WHERE id = ?', status, id); }
export async function claimMessage(db: SQLiteDatabase, id: number): Promise<boolean> { const result = await db.runAsync(`UPDATE messages SET status = 'executed' WHERE id = ? AND status = 'pending'`, id); return result.changes === 1; }
export async function cancelMessage(db: SQLiteDatabase, id: number) { await setMessageStatus(db, id, 'cancelled'); }
export async function getPendingIntent(db: SQLiteDatabase, conversationId: string): Promise<PendingIntent | null> { const row = await db.getFirstAsync<{ pending_intent_json: string | null }>('SELECT pending_intent_json FROM conversations WHERE id = ?', conversationId); return row?.pending_intent_json ? JSON.parse(row.pending_intent_json) : null; }
export async function savePendingIntent(db: SQLiteDatabase, conversationId: string, intent: PendingIntent | null) { await db.runAsync('UPDATE conversations SET pending_intent_json = ? WHERE id = ?', intent ? JSON.stringify(intent) : null, conversationId); }
export async function getTaskDraft(db: SQLiteDatabase, conversationId: string): Promise<TaskDraft | null> { const row = await db.getFirstAsync<{ pending_intent_json: string | null }>('SELECT pending_intent_json FROM conversations WHERE id = ?', conversationId); return row?.pending_intent_json ? JSON.parse(row.pending_intent_json) : null; }
export async function saveTaskDraft(db: SQLiteDatabase, conversationId: string, draft: TaskDraft | null) { await db.runAsync('UPDATE conversations SET pending_intent_json = ? WHERE id = ?', draft ? JSON.stringify(draft) : null, conversationId); }
export async function getMessageByProposal(db: SQLiteDatabase, proposalId: string): Promise<Message | null> { const row = await db.getFirstAsync<Row>('SELECT * FROM messages WHERE proposal_id = ?', proposalId); return row ? map(row) : null; }
export async function updateProposal(db: SQLiteDatabase, proposalId: string, action: AssistantAction, content: string, taskId?: string) { await db.runAsync('UPDATE messages SET proposal_json = ?, content = ?, task_id = ? WHERE proposal_id = ?', JSON.stringify(action), content, taskId ?? null, proposalId); }
export async function clearConversations(db: SQLiteDatabase) { await db.runAsync('DELETE FROM conversations'); }
