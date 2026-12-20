import type { SQLiteDatabase } from 'expo-sqlite';

/** In-memory test double for the follow-up repository's parameterized SQL. */
export function followupTestDatabase() {
  let settings: Record<string, unknown> | undefined;
  const occurrences = new Map<string, Record<string, unknown>>();
  const events = new Set<string>();
  const plans = new Map<string, Record<string, unknown>>();
  const reminders = new Map<string, Record<string, unknown>>();
  const tasks = new Map<string, Record<string, unknown>>();
  const db = {
    withExclusiveTransactionAsync: async (operation: (db: SQLiteDatabase) => Promise<void>) => operation(db),
    getFirstAsync: async (sql: string, ...args: unknown[]) => {
      if (sql.includes('FROM app_settings')) return settings;
      if (sql.includes('FROM notification_events')) return events.has(`${args[0]}:${args[1]}`) ? { request_id: args[0] } : null;
      if (sql.includes('FROM tasks')) return tasks.get(String(args[0])) ?? null;
      if (sql.includes('FROM reminders')) return reminders.get(String(args[0])) ?? null;
      const row = occurrences.get(`${args[0]}:${args[1]}`);
      return row ? { ...row } : null;
    },
    getAllAsync: async (sql: string) => sql.includes('FROM tasks') ? [...tasks.values()].map(row=>({...row})) : sql.includes('FROM reminders') ? [...reminders.values()].map(row=>({...row})) : sql.includes('FROM notification_requests') ? [...plans.values()].map(row => ({...row})) : [...occurrences.values()].filter((row) => !sql.includes('notification_id IS NOT NULL') || row.notification_id !== null).map((row) => ({ ...row })),
    runAsync: async (sql: string, ...args: unknown[]) => {
      if (sql.includes('INSERT INTO notification_requests')) {
        plans.set(String(args[0]), { identifier: args[0], reminder_id: args[1], occurrence_key: args[2], kind: args[3], scheduled_at: args[4], state: args[5], policy_key: args[6] });
        return { changes: 1 };
      }
      if (sql.includes('UPDATE notification_requests')) {
        const plan = plans.get(String(args[1]));
        if (plan) plan.state = args[0];
        return { changes: plan ? 1 : 0 };
      }
      if (sql.includes('INSERT INTO app_settings')) {
        const [mode, balanced, persistent, limit, start, end, timezone] = args;
        settings = { followup_mode: mode, balanced_interval_minutes: balanced, persistent_interval_minutes: persistent, daily_notification_limit: limit, quiet_start: start, quiet_end: end, timezone };
        return { changes: 1 };
      }
      if (sql.includes('INSERT INTO reminder_occurrences')) {
        const [id, reminderId, key, at, created, updated] = args;
        if (occurrences.has(String(id))) return { changes: 0 };
        occurrences.set(String(id), { id, reminder_id: reminderId, occurrence_key: key, scheduled_at: at, status: 'pending', completed_at: null, auto_followups_delivered: 0, auto_followups_scheduled: 0, next_followup_at: null, notification_id: null, notification_kind: null, snoozed_until: null, initial_delivered_at: null, last_delivery_at: null, created_at: created, updated_at: updated });
        return { changes: 1 };
      }
      if (sql.includes('INSERT INTO notification_events')) {
        const key = `${args[0]}:${args[1]}`;
        if (events.has(key)) return { changes: 0 };
        events.add(key); return { changes: 1 };
      }
      if (sql.includes('UPDATE reminders SET next_at')) {
        const current = [...reminders.values()].find((row) => row.id === args.at(-1));
        if (!current) return { changes: 0 };
        Object.assign(current, { next_at: args[0], notification_id: args[1], status: args[0] ? 'scheduled' : 'unscheduled', snoozed_until: args[3], updated_at: args[4] });
        return { changes: 1 };
      }
      if (sql.includes('UPDATE reminders SET occurrence_key')) {
        const current = [...reminders.values()].find((row) => row.id === args.at(-1));
        if (current) Object.assign(current, { occurrence_key: args[0], updated_at: args[1] });
        return { changes: current ? 1 : 0 };
      }
      if (sql.includes('INSERT INTO reminder_history')) return { changes: 1 };
      if (sql.includes('UPDATE tasks SET status')) {
        const task = tasks.get(String(args.at(-1)));
        if (!task || task.deleted_at) return { changes: 0 };
        Object.assign(task, { status: args[0], completed_at: args[1], updated_at: args[2], revision: Number(task.revision) + 1 });
        return { changes: 1 };
      }
      if (sql.includes('FROM reminders')) return null;
      const row = occurrences.get(String(args.at(-1)));
      if (!row) return { changes: 0 };
      if (sql.includes('SET snoozed_until = NULL')) {
        row.snoozed_until = null; row.updated_at = args[0];
      } else if (sql.includes("SET status = 'completed'")) {
        if (row.status !== 'pending') return { changes: 0 };
        Object.assign(row, { status: 'completed', completed_at: args[0], notification_id: null, next_followup_at: null, snoozed_until: null, updated_at: args[1] });
      } else if (sql.includes("status = 'pending'") && sql.includes('snoozed_until = ?')) {
        if (row.status !== 'pending') return { changes: 0 };
        row.snoozed_until = args[0]; row.updated_at = args[1];
      } else if (sql.includes("SET status = 'pending'")) {
        row.status = 'pending'; row.completed_at = null; row.updated_at = args[0];
      } else if (sql.includes('auto_followups_scheduled = auto_followups_scheduled')) {
        Object.assign(row, { next_followup_at: args[0], notification_id: args[1], snoozed_until: args[2] ? args[3] : row.snoozed_until, auto_followups_scheduled: Number(row.auto_followups_scheduled) + (args[4] ? 1 : 0), updated_at: args[5] });
      } else if (sql.includes('initial_delivered_at')) {
        if (args[0] === 'initial') row.initial_delivered_at ??= args[1];
        row.last_delivery_at = args[2]; row.auto_followups_delivered = Number(row.auto_followups_delivered) + (args[3] ? 1 : 0); row.next_followup_at = null; row.notification_id = null; row.notification_kind = null; row.updated_at = args[4];
      } else if (sql.includes('next_followup_at = ?')) {
        row.next_followup_at = args[0]; row.notification_id = args[1]; row.notification_kind = args[2]; row.updated_at = args[3];
      }
      return { changes: 1 };
    },
  } as unknown as SQLiteDatabase;
  return { db, occurrences, events, reminders, tasks };
}
