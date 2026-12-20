import type { SQLiteDatabase } from 'expo-sqlite';
import { defaultFollowupSettings, FollowupSettings } from './followup-policy';
import type { FollowupMode } from './followup-policy';
import type { ReminderOccurrence } from './occurrence-state';

export type StoredOccurrence = ReminderOccurrence & {
  id: string;
  automaticDelivered: number;
  nextScheduledAt: string | null;
  automaticScheduled: number;
  nextFollowupAt: string | null;
  notificationId: string | null;
  notificationKind: 'initial' | 'automatic' | 'snooze' | null;
  initialDeliveredAt: string | null;
  lastDeliveryAt: string | null;
};
type SettingsRow = { followup_mode: FollowupMode; balanced_interval_minutes: number; persistent_interval_minutes: number; daily_notification_limit: number; automatic_daily_limit?: number; quiet_start: string; quiet_end: string; timezone: string };
type OccurrenceRow = { id: string; reminder_id: string; occurrence_key: string; scheduled_at: string; status: 'pending' | 'completed'; completed_at: string | null; auto_followups_delivered: number; auto_followups_scheduled: number; next_followup_at: string | null; notification_id: string | null; notification_kind: 'initial' | 'automatic' | 'snooze' | null; snoozed_until: string | null; initial_delivered_at: string | null; last_delivery_at: string | null };

export async function getFollowupSettings(db: SQLiteDatabase): Promise<FollowupSettings> {
  const row = await db.getFirstAsync<SettingsRow>('SELECT * FROM app_settings WHERE id = 1');
  if (!row) {
    const settings = { ...defaultFollowupSettings, quietHours: { ...defaultFollowupSettings.quietHours, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } };
    await saveFollowupSettings(db, settings);
    return settings;
  }
  return { mode: row.followup_mode, balancedIntervalMinutes: 30, persistentIntervalMinutes: row.persistent_interval_minutes, dailyNotificationLimit: row.automatic_daily_limit ?? row.daily_notification_limit, quietHours: { start: row.quiet_start, end: row.quiet_end, timezone: row.timezone === 'device' ? Intl.DateTimeFormat().resolvedOptions().timeZone : row.timezone } };
}

export async function saveFollowupSettings(db: SQLiteDatabase, settings: FollowupSettings): Promise<void> {
  await db.runAsync(`INSERT INTO app_settings (id, followup_mode, balanced_interval_minutes, persistent_interval_minutes, automatic_daily_limit, quiet_start, quiet_end, timezone) VALUES (1, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET followup_mode = excluded.followup_mode, balanced_interval_minutes = excluded.balanced_interval_minutes, persistent_interval_minutes = excluded.persistent_interval_minutes, automatic_daily_limit = excluded.automatic_daily_limit, quiet_start = excluded.quiet_start, quiet_end = excluded.quiet_end, timezone = excluded.timezone`, settings.mode, settings.balancedIntervalMinutes, settings.persistentIntervalMinutes, settings.dailyNotificationLimit, settings.quietHours.start, settings.quietHours.end, settings.quietHours.timezone);
}

export async function ensureOccurrence(db: SQLiteDatabase, reminderId: string, key: string, scheduledAt: string, timestamp: string): Promise<StoredOccurrence> {
  await db.runAsync(`INSERT INTO reminder_occurrences (id, reminder_id, occurrence_key, scheduled_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(reminder_id, occurrence_key) DO NOTHING`, `${reminderId}:${key}`, reminderId, key, scheduledAt, timestamp, timestamp);
  const row = await db.getFirstAsync<OccurrenceRow>('SELECT * FROM reminder_occurrences WHERE reminder_id = ? AND occurrence_key = ?', reminderId, key);
  if (!row) throw new Error('The reminder occurrence could not be saved.');
  return mapOccurrence(row);
}
export async function getOccurrence(db: SQLiteDatabase, reminderId: string, key: string): Promise<StoredOccurrence | null> {
  const row = await db.getFirstAsync<OccurrenceRow>('SELECT * FROM reminder_occurrences WHERE reminder_id = ? AND occurrence_key = ?', reminderId, key);
  return row ? mapOccurrence(row) : null;
}
export async function setOccurrenceSchedule(db: SQLiteDatabase, id: string, nextAt: string | null, notificationId: string | null, timestamp: string, kind: 'initial' | 'automatic' | 'snooze' | null = null): Promise<void> {
  await db.runAsync('UPDATE reminder_occurrences SET next_followup_at = ?, notification_id = ?, notification_kind = ?, updated_at = ? WHERE id = ?', nextAt, notificationId, kind, timestamp, id);
}
export async function updateOccurrenceSchedule(db: SQLiteDatabase, occurrence: StoredOccurrence, nextAt: string | null, notificationId: string | null, timestamp: string, snooze = false): Promise<void> {
  await db.runAsync(`UPDATE reminder_occurrences SET next_followup_at = ?, notification_id = ?, snoozed_until = CASE WHEN ? THEN ? ELSE snoozed_until END, auto_followups_scheduled = auto_followups_scheduled + ?, updated_at = ? WHERE id = ?`, nextAt, notificationId, snooze ? 1 : 0, nextAt, nextAt && !snooze ? 1 : 0, timestamp, occurrence.id);
}
/** Legacy *_delivered columns count elapsed scheduling attempts conservatively, not confirmed OS delivery. */
export async function markOccurrenceElapsed(db: SQLiteDatabase, occurrence: StoredOccurrence, kind: 'initial' | 'automatic', timestamp: string): Promise<void> {
  await db.runAsync(`UPDATE reminder_occurrences SET initial_delivered_at = CASE WHEN ? = 'initial' THEN COALESCE(initial_delivered_at, ?) ELSE initial_delivered_at END, last_delivery_at = ?, auto_followups_delivered = auto_followups_delivered + ?, next_followup_at = NULL, notification_id = NULL, notification_kind = NULL, updated_at = ? WHERE id = ?`, kind, timestamp, timestamp, kind === 'automatic' ? 1 : 0, timestamp, occurrence.id);
}
export async function completeStoredOccurrence(db: SQLiteDatabase, id: string, timestamp: string): Promise<boolean> {
  const result = await db.runAsync(`UPDATE reminder_occurrences SET status = 'completed', completed_at = COALESCE(completed_at, ?), notification_id = NULL, next_followup_at = NULL, snoozed_until = NULL, updated_at = ? WHERE id = ? AND status = 'pending'`, timestamp, timestamp, id);
  return result.changes === 1;
}
export async function reopenStoredOccurrence(db: SQLiteDatabase, id: string, timestamp: string): Promise<void> {
  await db.runAsync(`UPDATE reminder_occurrences SET status = 'pending', completed_at = NULL, updated_at = ? WHERE id = ?`, timestamp, id);
}
export async function hasNotificationEvent(db: SQLiteDatabase, requestId: string, action: string): Promise<boolean> {
  return !!(await db.getFirstAsync<{ request_id: string }>('SELECT request_id FROM notification_events WHERE request_id = ? AND action_identifier = ?', requestId, action));
}
export async function claimNotificationEvent(db: SQLiteDatabase, requestId: string, action: string, taskId: string, reminderId: string | undefined, occurrenceKey: string | undefined, timestamp: string): Promise<boolean> {
  const result = await db.runAsync(`INSERT INTO notification_events (request_id, action_identifier, task_id, reminder_id, occurrence_key, processed_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(request_id, action_identifier) DO NOTHING`, requestId, action, taskId, reminderId ?? null, occurrenceKey ?? null, timestamp);
  return result.changes === 1;
}
function mapOccurrence(row: OccurrenceRow): StoredOccurrence {
  return { id: row.id, reminderId: row.reminder_id, key: row.occurrence_key, scheduledAt: row.scheduled_at, status: row.status, completedAt: row.completed_at, automaticDelivered: row.auto_followups_delivered, automaticScheduled: row.auto_followups_scheduled, nextFollowupAt: row.next_followup_at, notificationId: row.notification_id, notificationKind: row.notification_kind, snoozedUntil: row.snoozed_until, nextScheduledAt: row.snoozed_until && row.snoozed_until === row.next_followup_at ? row.snoozed_until : null, initialDeliveredAt: row.initial_delivered_at, lastDeliveryAt: row.last_delivery_at };
}

export async function listOccurrences(db: SQLiteDatabase): Promise<StoredOccurrence[]> {
  return (await db.getAllAsync<OccurrenceRow>('SELECT * FROM reminder_occurrences')).map(mapOccurrence);
}

export async function clearOccurrenceSnooze(db: SQLiteDatabase, id: string, timestamp: string): Promise<void> {
  await db.runAsync('UPDATE reminder_occurrences SET snoozed_until = NULL, updated_at = ? WHERE id = ?', timestamp, id);
}
export async function listReminderIdsWithOccurrences(db: SQLiteDatabase): Promise<string[]> {
  return (await db.getAllAsync<{ reminder_id: string }>('SELECT DISTINCT reminder_id FROM reminder_occurrences')).map((row) => row.reminder_id);
}
export async function listPendingOccurrenceRequests(db: SQLiteDatabase): Promise<{ reminderId: string; key: string; notificationId: string }[]> {
  return (await db.getAllAsync<{ reminder_id: string; occurrence_key: string; notification_id: string }>("SELECT reminder_id, occurrence_key, notification_id FROM reminder_occurrences WHERE notification_id IS NOT NULL")).map((row) => ({ reminderId: row.reminder_id, key: row.occurrence_key, notificationId: row.notification_id }));
}

export type NotificationPlan = {
  identifier: string; reminderId: string; occurrenceKey: string;
  kind: 'initial' | 'automatic' | 'snooze'; at: string;
  state: 'planned' | 'scheduled' | 'elapsed' | 'cancelled' | 'failed'; policyKey: string;
};
export async function listNotificationPlans(db: SQLiteDatabase): Promise<NotificationPlan[]> {
  return (await db.getAllAsync<any>('SELECT * FROM notification_requests')).map(row => ({ identifier: row.identifier, reminderId: row.reminder_id, occurrenceKey: row.occurrence_key, kind: row.kind, at: row.scheduled_at, state: row.state, policyKey: row.policy_key }));
}
export async function saveNotificationPlan(db: SQLiteDatabase, plan: NotificationPlan): Promise<void> {
  await db.runAsync(`INSERT INTO notification_requests (identifier, reminder_id, occurrence_key, kind, scheduled_at, state, policy_key) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(identifier) DO UPDATE SET scheduled_at = excluded.scheduled_at, state = excluded.state, policy_key = excluded.policy_key`, plan.identifier, plan.reminderId, plan.occurrenceKey, plan.kind, plan.at, plan.state, plan.policyKey);
}
export async function setNotificationPlanState(db: SQLiteDatabase, identifier: string, state: NotificationPlan['state']): Promise<void> {
  await db.runAsync('UPDATE notification_requests SET state = ? WHERE identifier = ?', state, identifier);
}
