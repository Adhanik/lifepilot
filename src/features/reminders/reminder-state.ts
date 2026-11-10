import type { Reminder } from './reminder-model';

export function reminderStatus(reminder: Reminder, permissionGranted: boolean, now = new Date()): string {
  if (reminder.status === 'disabled') return 'Reminders are disabled for this task.';
  if (!permissionGranted) return 'Notifications are disabled. Enable them in iPhone Settings to receive this reminder.';
  if (!reminder.nextAt) return reminder.recurrence === 'once' ? 'This one-time reminder has expired. Choose a new reminder time to schedule it again.' : 'No upcoming occurrence is currently scheduled. Edit the reminder to schedule it again.';
  if (new Date(reminder.nextAt) <= now) return 'This reminder time has passed. LifePilot will reconcile it when the app becomes active.';
  if (!reminder.notificationId) return 'This reminder could not be scheduled. Reopen it to try again.';
  return reminder.snoozedUntil ? `Snoozed until ${new Date(reminder.snoozedUntil).toLocaleString()}` : `Scheduled for ${new Date(reminder.nextAt).toLocaleString()}`;
}
