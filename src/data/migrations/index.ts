import type { SQLiteDatabase } from 'expo-sqlite';
import { createTasks } from './001_create_tasks';
import { addDueTimePrecision } from './002_add_due_time_precision';

import { createReminders } from './003_create_reminders';

import { createConversations } from './004_create_conversations';
import { addPendingIntents } from './005_pending_intents';
import { addProposalIdentity } from './006_proposal_identity';
import { addMessageDrafts } from './007_message_drafts';
import { addFollowupPolicies } from './008_followup_policies';
import { addOccurrenceDelivery } from './009_occurrence_delivery';
const migrations = [{ version: 1, sql: createTasks }, { version: 2, sql: addDueTimePrecision }, { version: 3, sql: createReminders }, { version: 4, sql: createConversations }, { version: 5, sql: addPendingIntents }, { version: 6, sql: addProposalIdentity }, { version: 7, sql: addMessageDrafts }, { version: 8, sql: addFollowupPolicies }, { version: 9, sql: addOccurrenceDelivery }];

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  const result = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = result?.user_version ?? 0;

  if (currentVersion > migrations.length) {
    throw new Error('This database was created by a newer version of LifePilot. Your data has not been changed.');
  }

  for (const migration of migrations) {
    if (migration.version <= currentVersion) continue;
    await db.withExclusiveTransactionAsync(async (transaction) => {
      await transaction.execAsync(migration.sql);
      await transaction.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
  }
}
