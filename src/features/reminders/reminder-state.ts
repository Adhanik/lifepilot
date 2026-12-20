import type { Reminder } from './reminder-model';

export function reminderStatus(reminder: Reminder, permissionGranted: boolean, now = new Date()): string {
  if (reminder.status === 'disabled') return 'Reminders are disabled for this task.';
  if (!permissionGranted) return 'Notifications are disabled. Enable them in iPhone Settings to receive this reminder.';
  if (!reminder.nextAt) return reminder.recurrence === 'once' ? 'This one-time reminder has expired. Choose a new reminder time to schedule it again.' : 'No upcoming occurrence is currently scheduled. Edit the reminder to schedule it again.';
  if (new Date(reminder.nextAt) <= now) return 'This reminder time has passed. LifePilot will reconcile it when the app becomes active.';
  if (!reminder.notificationId) return 'This reminder could not be scheduled. Reopen it to try again.';
  return reminder.snoozedUntil ? `Snoozed until ${new Date(reminder.snoozedUntil).toLocaleString()}` : `Scheduled for ${new Date(reminder.nextAt).toLocaleString()}`;
}


import type { StoredOccurrence } from './followup-repository';
import { readableSchedule } from '../tasks/date-label';
/** Shared read projection. Never attach another occurrence's snooze to this row. */
export function projectReminder(reminder: Reminder, occurrence: StoredOccurrence | undefined, now = new Date()): Reminder {
  const current = occurrence && occurrence.key === reminder.occurrenceKey && occurrence.status === 'pending' ? occurrence : undefined;
  const future = current?.notificationId && current.nextFollowupAt && new Date(current.nextFollowupAt) > now;
  return { ...reminder, nextAt: current?.scheduledAt ?? reminder.nextAt,
    snoozedUntil: current?.snoozedUntil && new Date(current.snoozedUntil) > now ? current.snoozedUntil : null,
    nextNotificationAt: future ? current.nextFollowupAt : null,
    nextNotificationKind: future ? current.notificationKind : null };
}
export function nextReminderLabel(reminder: Reminder, now = new Date()): string {
  if (reminder.notificationVerification === 'stale') {
    const at=reminder.nextNotificationAt;
    if(reminder.notificationRefreshing && at && new Date(at)>now) {
      return `${reminder.nextNotificationKind==='snooze'?'Snoozed until':reminder.nextNotificationKind==='automatic'?'Next follow-up':'Next reminder'} ${readableSchedule(at,true,now)} · ↻`;
    }
    return 'Notification schedule unverified';
  }
  if (reminder.notificationVerification === 'unverified') return 'Notification schedule unverified';
  const at = reminder.nextNotificationAt;
  if (!at || new Date(at) <= now) return `No upcoming notification scheduled${reminder.notificationReason ? ' · ' + reminder.notificationReason : ''}`;
  return `${reminder.nextNotificationKind === 'snooze' ? 'Snoozed until' : reminder.nextNotificationKind === 'automatic' ? 'Next follow-up' : 'Next reminder'} ${readableSchedule(at, true, now)}`;
}
export const recurrenceLabel = { once: 'One time', daily: 'Every day', weekly: 'Every week', monthly: 'Every month', weekdays: 'Selected weekdays' };

/** Verification evidence is scoped to schedule, task state, policy and local calendar day. */
export function schedulingIdentity(r: Reminder, task: {dueAt: string | null; status: string; revision: number} | undefined, settings: unknown) {
  return JSON.stringify([r.id,r.taskId,r.occurrenceKey,r.policyGeneration,r.nextAt,r.notificationId,r.snoozedUntil,r.status,r.offset,r.customAt,r.recurrence,r.weekdays,r.timezone,r.followupMode,r.followupIntervalMinutes,task?.dueAt,task?.status,task?.revision,settings,new Date().toDateString()]);
}
