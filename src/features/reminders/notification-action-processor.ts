import { globalReconciliationFailure } from './followup-engine';
import { readableSchedule } from '../tasks/date-label';
import { getFollowupSettings, listNotificationPlans } from './followup-repository';
import type { SQLiteDatabase } from 'expo-sqlite';
import { getTask } from '@/features/tasks/task-repository';
import { getReminder, history, updateSchedule, enableFollowupScheduling } from './reminder-repository';
import { ensureOccurrence } from './followup-repository';
import { nextOccurrence } from './reminder-model';
import { claimNotificationEvent, getOccurrence, hasNotificationEvent } from './followup-repository';
import { completeFollowupOccurrence, FollowupNativeAdapter, reconcileFollowupWithAdapter, snoozeFollowupWithAdapter } from './followup-engine';
import { ActionableNotificationIdentity } from './notification-actions';

export type NotificationAction = 'done' | 'snooze15' | 'stillPending';
export type NotificationActionResult = {
  status: 'processed' | 'already_processed' | 'ignored' | 'retry';
  scheduled?: boolean;
  /** No future request is required by policy and no scheduling failure occurred. */
  noScheduleRequired?: boolean;
  message: string;
};
export type NotificationActionRun = <T>(operation: () => Promise<T>) => Promise<T | undefined>;

const occurrenceActions = new Map<string, Promise<unknown>>();
function serializeOccurrenceAction<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = occurrenceActions.get(key) ?? Promise.resolve();
  const result = previous.catch(() => undefined).then(operation);
  occurrenceActions.set(key, result);
  void result.finally(() => { if (occurrenceActions.get(key) === result) occurrenceActions.delete(key); }).catch(() => undefined);
  return result;
}

export async function processNotificationAction(
  db: SQLiteDatabase, requestId: string, action: NotificationAction,
  identity: ActionableNotificationIdentity, native: FollowupNativeAdapter,
  now = new Date(), run: NotificationActionRun = async (operation) => operation(),
): Promise<NotificationActionResult> {
  return serializeOccurrenceAction(identity.reminderId, async () => (await run(() => processValidatedNotificationAction(db, requestId, action, identity, native, now, async operation => operation()))) ?? { status: 'retry', message: 'This action is still being processed. Reopen LifePilot to check its status.' });
}

async function processValidatedNotificationAction(
  db: SQLiteDatabase, requestId: string, action: NotificationAction,
  identity: ActionableNotificationIdentity, native: FollowupNativeAdapter,
  now: Date, run: NotificationActionRun,
): Promise<NotificationActionResult> {
  const alreadyProcessed = await hasNotificationEvent(db, requestId, action);
  if (alreadyProcessed && action !== 'done') {
    return { status: 'already_processed', message: 'This notification action was already processed.' };
  }
  const task = await getTask(db, identity.taskId);
  const reminder = await getReminder(db, identity.taskId);
  if (!task || task.deletedAt || !reminder || reminder.id !== identity.reminderId) {
    return { status: 'ignored', message: 'This reminder is no longer available. No changes were made.' };
  }
  const occurrence = await getOccurrence(db, reminder.id, identity.occurrenceKey);
  if (!occurrence || occurrence.scheduledAt !== identity.occurrenceKey || (reminder.occurrenceKey && reminder.occurrenceKey !== identity.occurrenceKey && !(action === 'done' && occurrence.status === 'completed'))) {
    return { status: 'ignored', message: 'This reminder occurrence is no longer current. No changes were made.' };
  }
  // An intentional reopen must not allow an old, already-claimed Done to complete it again.
  if (alreadyProcessed && occurrence.status !== 'completed') {
    return { status: 'already_processed', message: 'This notification action was already processed.' };
  }
  // A policy edit must not invalidate a legitimate completion for the same occurrence.
  if (action !== 'done' && identity.policyGeneration !== (reminder.policyGeneration ?? 1)) {
    return { status: 'ignored', message: 'This reminder schedule has changed. Review the current reminder in LifePilot.' };
  }
  if (occurrence.status === 'completed' && action !== 'done') {
    return { status: 'ignored', message: 'This occurrence is already complete. No changes were made.' };
  }
  if (task.status === 'completed' && action !== 'done') {
    return { status: 'ignored', message: 'This task is already complete. No changes were made.' };
  }
  const timestamp = now.toISOString();
  const processed = async (scheduled?: boolean, message?: string): Promise<NotificationActionResult> => {
    const verified = await getOccurrence(db, reminder.id, identity.occurrenceKey);
    if (!verified || action === 'snooze15' && verified.snoozedUntil !== new Date(now.getTime() + 15 * 60000).toISOString()) throw new Error('The reminder occurrence could not be verified.');
    if (action === 'done' && verified?.status !== 'completed') throw new Error('Completion could not be verified.');
    await claimNotificationEvent(db, requestId, action, task.id, reminder.id, occurrence.key, timestamp);
    return { status: 'processed', scheduled, message: message ?? (action === 'done' ? 'Done. This occurrence is complete.' : action === 'snooze15' ? 'Snoozed for 15 minutes.' : 'Still pending. Follow-up settings remain applied.') };
  };

  if (action === 'done') {
    if (occurrence.status === 'completed' && (alreadyProcessed || reminder.occurrenceKey !== occurrence.key)) {
      await completeFollowupOccurrence(db, reminder.id, occurrence.key, native, timestamp, async operation => operation());
      return { status: 'already_processed', message: 'This occurrence is complete. Notification cleanup is verified.' };
    }
    if (reminder.recurrence === 'once') {
      const changed = await run(async () => {
        await completeFollowupOccurrence(db, reminder.id, occurrence.key, native, timestamp, async (operation) => operation());
        await updateSchedule(db, reminder.id, null, null, null);
      });
      if (changed === undefined && (await getOccurrence(db, reminder.id, occurrence.key))?.status !== 'completed') return { status: 'retry', message: 'Done is being processed. Reopen LifePilot if confirmation does not appear.' };
      if ((await getTask(db, task.id))?.status !== 'completed') throw new Error('Completion could not be verified.');
      return processed();
    }
    let completed = false;
    const changed = await run(async () => {
      completed = await completeFollowupOccurrence(db, reminder.id, occurrence.key, native, timestamp, async (operation) => operation());
    });
    if (changed === undefined && (await getOccurrence(db, reminder.id, occurrence.key))?.status !== 'completed') return { status: 'retry', message: 'Done is being processed. Reopen LifePilot if confirmation does not appear.' };
    if (!completed && (await getOccurrence(db, reminder.id, occurrence.key))?.status !== 'completed') throw new Error('Completion could not be verified.');
    const advanceAfter = new Date(occurrence.scheduledAt);
    const nextAt = nextOccurrence(reminder, task.dueAt, task.dueHasTime, advanceAfter, Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (nextAt) {
      const next = await ensureOccurrence(db, reminder.id, nextAt, nextAt, timestamp);
      await enableFollowupScheduling(db, reminder.id, next.key, timestamp);
      const scheduledNext = await reconcileFollowupWithAdapter(db, { ...reminder, nextAt, occurrenceKey: next.key, snoozedUntil: null }, task, native, now, run);
      await updateSchedule(db, reminder.id, nextAt, scheduledNext ? (await getOccurrence(db, reminder.id, next.key))?.notificationId ?? null : null, null);
      const result = await processed(scheduledNext ?? false);
      return scheduledNext ? result : { ...result, message: 'Done. This occurrence is complete, but the next recurring notification is not scheduled. Open LifePilot to retry.' };
    }
    return processed(false);
  }
  if (action === 'snooze15') {
    const until = new Date(now.getTime() + 15 * 60000).toISOString();
    const scheduled = await run(() => snoozeFollowupWithAdapter(db, reminder, task, until, native, now, async (operation) => operation(), occurrence.key));
    if (scheduled === undefined) return { status: 'retry', message: 'Snooze is being processed. Notification delivery is not yet verified.' };
    if (!scheduled) return { status: 'retry', scheduled: false, message: 'The snooze notification could not be scheduled, so the snooze was not saved. Check notification permission and try again.' };
    const requestId = (await getOccurrence(db, reminder.id, occurrence.key))?.notificationId ?? null;
    await updateSchedule(db, reminder.id, occurrence.scheduledAt, requestId, until);
    return processed(true);
  }
  const scheduled = await run(async () => {
    const result = await reconcileFollowupWithAdapter(db, reminder, task, native, now, async (operation) => operation());
    if (result) await history(db, reminder.id, 'missed', occurrence.key);
    return result;
  });
  if (scheduled === undefined) return { status: 'retry', message: 'Still pending was saved, but notification scheduling is not yet verified.' };
  const result = await processed(!!scheduled, await pendingActionFeedback(db, { ...reminder, occurrenceKey: occurrence.key }, native, now));
  const failed = (await listNotificationPlans(db)).some(p => p.reminderId === reminder.id && p.occurrenceKey === occurrence.key && p.state === 'failed' && new Date(p.at) > now);
  return { ...result, noScheduleRequired: !scheduled && !failed && !globalReconciliationFailure(db) && await native.permissionGranted() };
}

export async function processAssistantCompletion(db: SQLiteDatabase, taskId: string, key: string, native: FollowupNativeAdapter, now = new Date(), run: NotificationActionRun = async operation => operation()) {
  const reminder = await getReminder(db, taskId);
  if (!reminder || reminder.recurrence === 'once' || reminder.occurrenceKey !== key) {
    throw new Error('This occurrence changed since the proposal. Please review it again.');
  }
  const result = await processNotificationAction(db, `assistant:${reminder.id}:${key}`, 'done',
    { taskId, reminderId: reminder.id, occurrenceKey: key, policyGeneration: reminder.policyGeneration ?? 1 },
    native, now, run);
  if (result.status !== 'processed' && result.status !== 'already_processed') throw new Error(result.message);
}


export async function pendingActionFeedback(db: SQLiteDatabase, reminder: import('./reminder-model').Reminder, native: FollowupNativeAdapter, now: Date): Promise<string> {
  if (!await native.permissionGranted()) return 'Task remains pending. Notifications are disabled; enable them in Settings to receive reminders.';
  const settings = await getFollowupSettings(db);
  const mode = reminder.followupMode ?? settings.mode;
  const next = (await native.pending()).filter(r => r.reminderId === reminder.id && r.occurrenceKey === reminder.occurrenceKey && new Date(r.at) > now).sort((a,b) => a.at.localeCompare(b.at))[0];
  if (next) return `Still pending. ${next.kind === 'snooze' ? 'Snoozed until' : next.kind === 'automatic' ? 'Next follow-up' : 'Next reminder'} ${readableSchedule(next.at, true, now)}.`;
  if (globalReconciliationFailure(db)) return 'Task remains pending, but the next notification could not be scheduled. Reconciliation has not completed successfully; try again.';
  if (mode === 'gentle') return 'Task remains pending. Automatic follow-ups are disabled.';
  const plans = (await listNotificationPlans(db)).filter(p => p.reminderId === reminder.id && p.occurrenceKey === reminder.occurrenceKey);
  if (plans.some(p => p.state === 'failed' && new Date(p.at) > now)) return 'Task remains pending, but the next notification could not be scheduled. Check notification permission and try again.';
  const occurrence = reminder.occurrenceKey ? await getOccurrence(db, reminder.id, reminder.occurrenceKey) : null;
  if (mode === 'balanced' && occurrence && occurrence.automaticDelivered >= 1) return 'Task remains pending. The single automatic follow-up has already elapsed; no additional follow-up is scheduled.';
  return 'Task remains pending. No additional follow-up is scheduled within the current limit or notification availability.';
}
