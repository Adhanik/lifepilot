import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SQLiteDatabase } from 'expo-sqlite';
import { releaseMessageClaim, claimMessage, completeMessage, saveDraftProposal } from './conversation-repository';

const allowedStatuses = new Set(['complete', 'pending', 'cancelled', 'executed']);
function constrainedDatabase() {
  const row = { id: 7, status: 'pending', draft_json: JSON.stringify({ title: 'Protein powder' }), proposal_json: null as string | null, task_id: 'task-7', execution_token: null as string|null };
  const db = {
    runAsync: async (query: string, ...args: unknown[]) => {
      const status = args.find((value): value is string => typeof value === 'string' && ['complete', 'pending', 'cancelled', 'executed', 'executing'].includes(value));
      if (query.includes('SET status = ?') && status && !allowedStatuses.has(status)) throw new Error(`Error code 19: CHECK constraint failed: status IN ('complete', 'pending', 'cancelled', 'executed')`);
      if(query.includes('SET execution_token = NULL')){row.execution_token=null;return {changes:1};}
      if(query.includes('SET execution_token = ?')){assert.equal(args[1],7);if(row.execution_token===args[0])return {changes:0};row.execution_token=args[0] as string;return {changes:1};}
      if (query.includes('SET proposal_json')) { row.proposal_json = args[0] as string; row.task_id = args[1] as string; return { changes: 1 }; }
      if (query.includes("status = 'executed'")) { assert.equal(args[0], 'task-7'); row.task_id = args[0] as string; row.status = 'executed'; row.draft_json = null as unknown as string; return { changes: 1 }; }
      throw new Error(`Unexpected SQL: ${query}`);
    },
  } as unknown as SQLiteDatabase;
  return { db, row };
}
const action = { type: 'create_task' as const, task: { title: 'Protein powder', description: null, category: null, priority: 'none' as const, status: 'active' as const, dueAt: '2026-11-12T14:00:00.000Z', dueHasTime: true }, reminder: { offset: 'due' as const, customAt: null, recurrence: 'once' as const, weekdays: [] } };

test('Protein powder draft claim satisfies the existing messages status CHECK constraint', async () => {
  const { db, row } = constrainedDatabase();
  assert.equal(await claimMessage(db, 7), true);
  assert.equal(row.status, 'pending');
});

test('failed draft save retains proposal, draft, and stable ID for retry', async () => {
  const { db, row } = constrainedDatabase();
  await saveDraftProposal(db, 7, action, 'task-7');
  await claimMessage(db, 7);
  assert.equal(row.status, 'pending');
  assert.ok(row.draft_json?.includes('Protein powder'));
  assert.equal(row.task_id, 'task-7');
  assert.ok(row.proposal_json?.includes('Protein powder'));
  assert.equal(await claimMessage(db, 7), false);
  await releaseMessageClaim(db,7);
  assert.equal(await claimMessage(db,7),true);
  await completeMessage(db, 7, 'task-7');
  assert.equal(row.status, 'executed');
  assert.equal(row.draft_json, null);
});
