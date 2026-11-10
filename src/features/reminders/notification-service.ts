import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';
import { Reminder, nextOccurrence, snoozeTarget } from './reminder-model';
import { history, listReminders, updateSchedule } from './reminder-repository';
import type { Task } from '@/features/tasks/task-model';

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }) });

export async function getNotificationPermission() { return Notifications.getPermissionsAsync(); }
export async function requestNotificationPermission() { return Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false, provideAppNotificationSettings: true } }); }
export async function configureNotificationActions() {
  if (Platform.OS !== 'android') await Notifications.setNotificationChannelAsync('reminders', { name: 'Task reminders', importance: Notifications.AndroidImportance.DEFAULT });
  await Notifications.setNotificationCategoryAsync('lifepilot_reminder', [
    { identifier: 'complete', buttonTitle: 'Complete', options: { opensAppToForeground: false } },
    { identifier: 'snooze15', buttonTitle: 'Snooze 15 min', options: { opensAppToForeground: false } },
    { identifier: 'snooze1h', buttonTitle: 'Snooze 1 hour', options: { opensAppToForeground: false } },
    { identifier: 'snoozeTomorrow', buttonTitle: 'Tomorrow', options: { opensAppToForeground: false } },
  ]);
}

export async function scheduleReminder(db: SQLiteDatabase, reminder: Reminder, task: Task, now = new Date(), clearSnooze = false) {
  const fresh = (await listReminders(db)).find((item) => item.id === reminder.id);
  if (fresh && !clearSnooze) reminder = fresh;
  const permission = await getNotificationPermission();
  if (!permission.granted) { await updateSchedule(db, reminder.id, null, null); return; }
  if (task.deletedAt || (task.status === 'completed' && reminder.recurrence === 'once')) { await updateSchedule(db, reminder.id, null, null); return; }
  const snoozeDate = !clearSnooze && reminder.snoozedUntil ? new Date(reminder.snoozedUntil) : null;
  const nextAt = snoozeDate ? snoozeDate.toISOString() : nextOccurrence(reminder, task.dueAt, task.dueHasTime, now, Intl.DateTimeFormat().resolvedOptions().timeZone);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const stale = scheduled.filter((item) => item.content.data?.taskId === task.id);
  await Promise.all(stale.map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
  if (!nextAt) { await updateSchedule(db, reminder.id, null, null, null); if (reminder.nextAt) await history(db, reminder.id, 'missed'); return; }
  const seconds = Math.max(1, Math.ceil((new Date(nextAt).getTime() - now.getTime()) / 1000));
  const identifier = await Notifications.scheduleNotificationAsync({ content: { title: task.title, body: task.description || 'It’s time for this task.', data: { taskId: task.id, reminderId: reminder.id }, categoryIdentifier: 'lifepilot_reminder', ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}) }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, repeats: false } });
  await updateSchedule(db, reminder.id, nextAt, identifier, null);
  await history(db, reminder.id, 'scheduled', nextAt);
}

export async function reconcileReminders(db: SQLiteDatabase, tasks: Task[]) {
  await configureNotificationActions();
  const reminders = await listReminders(db);
  for (const reminder of reminders) {
    const task = tasks.find((item) => item.id === reminder.taskId);
    if (!task) continue;
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const nativeExists = scheduled.some((item) => item.identifier === reminder.notificationId);
    const due = reminder.nextAt ? new Date(reminder.nextAt) : null;
    const timezoneChanged = reminder.timezone !== Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!reminder.notificationId || !nativeExists || !due || due <= new Date() || timezoneChanged || reminder.status !== 'scheduled') await scheduleReminder(db, reminder, task);
  }
}

export async function cancelReminder(db: SQLiteDatabase, reminder: Reminder | null) {
  if (!reminder) return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled.filter((item) => item.content.data?.reminderId === reminder.id).map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
  await updateSchedule(db, reminder.id, null, null, null);
}

const reminderQueues = new Map<string, Promise<unknown>>();
function serialize<T>(id: string, operation: () => Promise<T>): Promise<T> {
  const previous = reminderQueues.get(id) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(operation);
  reminderQueues.set(id, next);
  return next.finally(() => { if (reminderQueues.get(id) === next) reminderQueues.delete(id); });
}

export async function snoozeReminder(db: SQLiteDatabase, task: Task, reminder: Reminder, option: '15m' | '1h' | 'tomorrow', now = new Date()) {
  return serialize(reminder.id, async () => {
    const fresh = (await listReminders(db)).find((item) => item.id === reminder.id) ?? reminder;
    const date = snoozeTarget(option, now);
    if (fresh.snoozedUntil === date.toISOString() && fresh.nextAt === date.toISOString() && fresh.notificationId) return;
    await cancelReminder(db, fresh);
    const updated = { ...fresh, snoozedUntil: date.toISOString(), nextAt: null };
    await updateSchedule(db, fresh.id, null, null, date.toISOString());
    await scheduleReminder(db, updated, task, now);
    await history(db, fresh.id, 'snoozed', date.toISOString());
  });
}

export async function notificationDiagnostics() {
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  return pending.map((item) => ({ id: item.identifier, taskId: item.content.data?.taskId, reminderId: item.content.data?.reminderId, trigger: item.trigger }));
}
