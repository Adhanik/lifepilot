import type { SQLiteDatabase } from 'expo-sqlite';
import type { Reminder } from './reminder-model';
import type { Task } from '@/features/tasks/task-model';
import { getFollowupSettings, getOccurrence, ensureOccurrence, setOccurrenceSchedule, updateOccurrenceSchedule, listOccurrences, markOccurrenceDelivery, completeStoredOccurrence, clearOccurrenceSnooze } from './followup-repository';
import { nextAutomaticFollowup } from './followup-policy';
import { occurrenceKey } from './occurrence-state';
import { nextOccurrence } from './reminder-model';
import { enableFollowupScheduling, updateSchedule } from './reminder-repository';
import { createSerialQueue } from './native-notification-timeout';

export type FollowupRequest = { identifier: string; taskId: string; reminderId: string; occurrenceKey: string; generation: number; kind: 'initial' | 'automatic' | 'snooze'; at: string; title: string };
export type FollowupNativeAdapter = {
  permissionGranted(): Promise<boolean>;
  pending(): Promise<FollowupRequest[]>;
  schedule(request: FollowupRequest): Promise<void>;
  cancel(identifier: string): Promise<void>;
};
const queue = createSerialQueue();
export function currentOccurrenceKey(reminder: Reminder, now: Date): string {
  return occurrenceKey(reminder.snoozedUntil ?? reminder.nextAt ?? now.toISOString());
}
function requestId(reminderId: string, key: string, kind: FollowupRequest['kind']): string {
  return `followup:${reminderId}:${key}:${kind}`;
}
async function deliveredToday(db: SQLiteDatabase, at: Date, timezone: string): Promise<number> {
  const occurrences = await listOccurrences(db);
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(at);
  return occurrences.filter((item) => item.lastDeliveryAt && new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date(item.lastDeliveryAt)) === day).length;
}
async function nextRequest(db: SQLiteDatabase, reminder: Reminder, task: Task, now: Date): Promise<FollowupRequest | null> {
  if (task.status === 'completed' || task.deletedAt) return null;
  const settings = await getFollowupSettings(db);
  const initialAt = reminder.nextAt ?? task.dueAt;
  if (!initialAt) return null;
  const occurrences = await listOccurrences(db);
  const current = occurrences.filter((item) => item.reminderId === reminder.id && item.status === 'pending').sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))[0];
  const key = reminder.nextAt ?? current?.key ?? currentOccurrenceKey(reminder, now);
  const occurrence = await ensureOccurrence(db, reminder.id, key, initialAt, now.toISOString());
  if (occurrence.status === 'completed') return null;
  if (occurrence.snoozedUntil && new Date(occurrence.snoozedUntil) > now) {
    return { identifier: requestId(reminder.id, key, 'snooze'), taskId: task.id, reminderId: reminder.id, occurrenceKey: key, generation: reminder.policyGeneration ?? 1, kind: 'snooze', at: occurrence.snoozedUntil, title: task.title };
  }
  if (!occurrence.initialDeliveredAt && new Date(initialAt) > now) {
    return { identifier: requestId(reminder.id, key, 'initial'), taskId: task.id, reminderId: reminder.id, occurrenceKey: key, generation: reminder.policyGeneration ?? 1, kind: 'initial', at: initialAt, title: task.title };
  }
  const at = nextAutomaticFollowup({ initialAt: occurrence.lastDeliveryAt ?? initialAt, now: now.toISOString(), completed: false, automaticDelivered: occurrence.automaticDelivered, deliveredToday: await deliveredToday(db, now, settings.quietHours.timezone) }, settings, { mode: reminder.followupMode, intervalMinutes: reminder.followupIntervalMinutes });
  if (!at) return null;
  return { identifier: requestId(reminder.id, key, 'automatic'), taskId: task.id, reminderId: reminder.id, occurrenceKey: key, generation: reminder.policyGeneration ?? 1, kind: 'automatic', at: at.toISOString(), title: task.title };
}

export async function recoverFollowupDeliveries(db: SQLiteDatabase, native: FollowupNativeAdapter, now = new Date()): Promise<void> {
  const [occurrences, pending] = await Promise.all([listOccurrences(db), native.pending()]);
  const pendingIds = new Set(pending.map((request) => request.identifier));
  for (const occurrence of occurrences) {
    if (occurrence.status !== 'pending' || !occurrence.nextFollowupAt || new Date(occurrence.nextFollowupAt) > now || !occurrence.notificationId || pendingIds.has(occurrence.notificationId)) continue;
    const kind = occurrence.notificationKind;
    if (kind === 'snooze') {
      const snoozed = await getOccurrence(db, occurrence.reminderId, occurrence.key);
      if (snoozed) await clearOccurrenceSnooze(db, snoozed.id, occurrence.nextFollowupAt);
      if (snoozed) await setOccurrenceSchedule(db, snoozed.id, null, null, occurrence.nextFollowupAt);
      continue;
    }
    if (!kind) continue;
    await markOccurrenceDelivery(db, occurrence, kind, occurrence.nextFollowupAt);
  }
}

export async function recoverRecurringOccurrence(db: SQLiteDatabase, reminder: Reminder, task: Task, native: FollowupNativeAdapter, now: Date): Promise<Reminder> {
  if (reminder.recurrence === 'once') return reminder;
  const current = reminder.occurrenceKey ? await getOccurrence(db, reminder.id, reminder.occurrenceKey) : null;
  const pendingRequests = await native.pending();
  const missingInitialSchedule = !!current && current.status === 'pending' && !current.initialDeliveredAt && !current.notificationId &&
    !pendingRequests.some((request) => request.reminderId === reminder.id && request.occurrenceKey === current.key);
  const stale = !reminder.nextAt || new Date(reminder.nextAt) <= now || missingInitialSchedule;
  if (current?.status !== 'completed' && !stale) return reminder;
  const advanceAfter = current?.status === 'completed' ? new Date(Math.max(now.getTime(), Date.parse(current.scheduledAt))) : now;
  const nextAt = nextOccurrence(reminder, task.dueAt, task.dueHasTime, advanceAfter, Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (!nextAt) return reminder;
  for (const request of pendingRequests) {
    if (request.reminderId === reminder.id && (stale || current?.status === 'completed')) await native.cancel(request.identifier);
  }
  await ensureOccurrence(db, reminder.id, nextAt, nextAt, now.toISOString());
  await enableFollowupScheduling(db, reminder.id, nextAt, now.toISOString());
  const advanced = { ...reminder, nextAt, occurrenceKey: nextAt, notificationId: null, snoozedUntil: null, status: 'scheduled' as const };
  const scheduled = await reconcileFollowupWithAdapter(db, advanced, task, native, now);
  await updateSchedule(db, reminder.id, nextAt, scheduled ? (await getOccurrence(db, reminder.id, nextAt))?.notificationId ?? null : null, null);
  return { ...advanced, notificationId: scheduled ? (await getOccurrence(db, reminder.id, nextAt))?.notificationId ?? null : null };
}

export function reconcileFollowupWithAdapter(db: SQLiteDatabase, reminder: Reminder, task: Task, native: FollowupNativeAdapter, now = new Date(), run: <T>(operation: () => Promise<T>) => Promise<T | undefined> = queue): Promise<boolean | undefined> {
  return run(async () => {
    const pending = await native.pending();
    const pendingOccurrences = (await listOccurrences(db)).filter((item) => item.reminderId === reminder.id && item.status === 'pending');
    const currentKey = reminder.recurrence === 'once'
      ? pendingOccurrences.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))[0]?.key
      : pendingOccurrences.sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))[0]?.key;
    const stale = pending.filter((request) => request.reminderId === reminder.id && request.generation !== (reminder.policyGeneration ?? 1));
    for (const request of stale) await native.cancel(request.identifier);
    const livePending = pending.filter((request) => !stale.some((item) => item.identifier === request.identifier));
    if (!await native.permissionGranted()) {
      const current = currentKey ? await getOccurrence(db, reminder.id, currentKey) : null;
      if (current) await setOccurrenceSchedule(db, current.id, null, null, now.toISOString());
      return false;
    }
    const desired = await nextRequest(db, reminder, task, now);
    if (!desired) {
      for (const request of livePending.filter((item) => item.reminderId === reminder.id && (!currentKey || item.occurrenceKey === currentKey))) await native.cancel(request.identifier);
      return false;
    }
    const equivalent = livePending.find((request) => request.reminderId === desired.reminderId && request.occurrenceKey === desired.occurrenceKey && request.kind === desired.kind && request.at === desired.at && request.generation === desired.generation);
    if (equivalent) {
      const occurrence = await getOccurrence(db, desired.reminderId, desired.occurrenceKey);
      if (occurrence) await setOccurrenceSchedule(db, occurrence.id, desired.at, equivalent.identifier, now.toISOString(), desired.kind);
      return true;
    }
    for (const request of livePending.filter((item) => item.identifier === desired.identifier || item.reminderId === reminder.id && item.occurrenceKey === desired.occurrenceKey && item.kind === 'automatic')) await native.cancel(request.identifier);
    const occurrence = (await getOccurrence(db, reminder.id, desired.occurrenceKey))!;
    await setOccurrenceSchedule(db, occurrence.id, desired.at, desired.identifier, now.toISOString(), desired.kind);
    try { await native.schedule(desired); return true; }
    catch { await setOccurrenceSchedule(db, occurrence.id, null, null, now.toISOString()); return false; }
  });
}
export function snoozeFollowupWithAdapter(db: SQLiteDatabase, reminder: Reminder, task: Task, until: string, native: FollowupNativeAdapter, now = new Date(), run: <T>(operation: () => Promise<T>) => Promise<T | undefined> = queue, occurrenceKeyOverride?: string): Promise<boolean | undefined> {
  return run(async () => {
    const key = occurrenceKeyOverride ?? currentOccurrenceKey(reminder, now);
    const occurrence = await ensureOccurrence(db, reminder.id, key, reminder.nextAt ?? task.dueAt ?? until, now.toISOString());
    if (occurrence.status === 'completed') return false;
    const identifier = requestId(reminder.id, key, 'snooze');
    if (occurrence.nextScheduledAt === until && (await native.pending()).some((request) => request.identifier === identifier && request.at === until)) return true;
    await updateOccurrenceSchedule(db, occurrence, until, identifier, now.toISOString(), true);
    await setOccurrenceSchedule(db, occurrence.id, until, identifier, now.toISOString(), 'snooze');
    const previousSnooze = occurrence.snoozedUntil;
    try { await native.schedule({ identifier, taskId: task.id, reminderId: reminder.id, occurrenceKey: key, generation: reminder.policyGeneration ?? 1, kind: 'snooze', at: until, title: task.title }); return true; }
    catch {
      if (previousSnooze) await updateOccurrenceSchedule(db, occurrence, previousSnooze, identifier, now.toISOString(), true);
      else await clearOccurrenceSnooze(db, occurrence.id, now.toISOString());
      await setOccurrenceSchedule(db, occurrence.id, null, null, now.toISOString());
      return false;
    }
  });
}

export async function completeFollowupOccurrence(db: SQLiteDatabase, reminderId: string, key: string, native: FollowupNativeAdapter, at: string, run: <T>(operation: () => Promise<T>) => Promise<T | undefined> = queue): Promise<boolean> {
  return (await run(async () => {
    const occurrence = await getOccurrence(db, reminderId, key);
    if (!occurrence) return false;
    const completed = await completeStoredOccurrence(db, occurrence.id, at);
    for (const request of await native.pending()) if (request.reminderId === reminderId && request.occurrenceKey === key) await native.cancel(request.identifier);
    return completed;
  })) ?? false;
}
