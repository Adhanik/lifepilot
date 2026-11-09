import type { SQLiteDatabase } from 'expo-sqlite';
import { Reminder, ReminderInput, RecurrenceType, ReminderOffset } from './reminder-model';

type Row = { id: string; task_id: string; offset: ReminderOffset; custom_at: string | null; recurrence: RecurrenceType; weekdays: string; timezone: string; next_at: string | null; notification_id: string | null; status: Reminder['status']; snoozed_until: string | null; created_at: string; updated_at: string };
function map(row: Row): Reminder { return { id: row.id, taskId: row.task_id, offset: row.offset, customAt: row.custom_at, recurrence: row.recurrence, weekdays: JSON.parse(row.weekdays), timezone: row.timezone, nextAt: row.next_at, notificationId: row.notification_id, status: row.status, snoozedUntil: row.snoozed_until, createdAt: row.created_at, updatedAt: row.updated_at }; }
export async function getReminder(db: SQLiteDatabase, taskId: string): Promise<Reminder | null> { const row = await db.getFirstAsync<Row>('SELECT * FROM reminders WHERE task_id = ?', taskId); return row ? map(row) : null; }
export async function listReminders(db: SQLiteDatabase): Promise<Reminder[]> { return (await db.getAllAsync<Row>('SELECT * FROM reminders')).map(map); }
export async function saveReminder(db: SQLiteDatabase, taskId: string, input: ReminderInput | null): Promise<Reminder | null> {
  const existing = await getReminder(db, taskId);
  if (!input) { if (existing) await db.runAsync('DELETE FROM reminders WHERE id = ?', existing.id); return existing; }
  const timestamp = new Date().toISOString();
  if (existing) { await db.runAsync(`UPDATE reminders SET offset = ?, custom_at = ?, recurrence = ?, weekdays = ?, timezone = ?, next_at = NULL, notification_id = NULL, snoozed_until = NULL, status = 'unscheduled', updated_at = ? WHERE id = ?`, input.offset, input.customAt, input.recurrence, JSON.stringify(input.weekdays), Intl.DateTimeFormat().resolvedOptions().timeZone, timestamp, existing.id); }
  else { await db.runAsync(`INSERT INTO reminders (id, task_id, offset, custom_at, recurrence, weekdays, timezone, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, localId(), taskId, input.offset, input.customAt, input.recurrence, JSON.stringify(input.weekdays), Intl.DateTimeFormat().resolvedOptions().timeZone, timestamp, timestamp); }
  return getReminder(db, taskId);
}
export async function updateSchedule(db: SQLiteDatabase, id: string, nextAt: string | null, notificationId: string | null, snoozedUntil?: string | null) { await db.runAsync(`UPDATE reminders SET next_at = ?, notification_id = ?, status = ?, snoozed_until = COALESCE(?, snoozed_until), updated_at = ? WHERE id = ?`, nextAt, notificationId, nextAt ? 'scheduled' : 'unscheduled', snoozedUntil ?? null, new Date().toISOString(), id); }
export async function history(db: SQLiteDatabase, reminderId: string, event: 'scheduled' | 'snoozed' | 'completed' | 'reopened' | 'missed', details?: string) { await db.runAsync('INSERT INTO reminder_history (reminder_id, event, occurred_at, details) VALUES (?, ?, ?, ?)', reminderId, event, new Date().toISOString(), details ?? null); }
function localId() { return `r-${Date.now()}-${Math.random().toString(36).slice(2)}`; }
