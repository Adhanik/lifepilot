import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';
import { Reminder, nextOccurrence, snoozeTarget } from './reminder-model';
import { history, listReminders, updateSchedule } from './reminder-repository';
import type { Task } from '@/features/tasks/task-model';
import { listTasks } from '@/features/tasks/task-repository';
import { planReconciliation } from './reconciliation';
import { createSerialQueue } from './native-notification-timeout';
import { planLateCompletion } from './notification-reconciliation';

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }) });

export async function getNotificationPermission() { return Notifications.getPermissionsAsync(); }
export async function requestNotificationPermission() { return Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false, provideAppNotificationSettings: true } }); }
export async function configureNotificationActions() {
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('reminders', { name: 'Task reminders', importance: Notifications.AndroidImportance.DEFAULT });
  await Notifications.setNotificationCategoryAsync('lifepilot_reminder', [
    { identifier: 'complete', buttonTitle: 'Complete', options: { opensAppToForeground: false } },
    { identifier: 'snooze15', buttonTitle: 'Snooze 15 min', options: { opensAppToForeground: false } },
    { identifier: 'snooze1h', buttonTitle: 'Snooze 1 hour', options: { opensAppToForeground: false } },
    { identifier: 'snoozeTomorrow', buttonTitle: 'Tomorrow', options: { opensAppToForeground: false } },
  ]);
}

const enqueueNotification = createSerialQueue();
async function serialize(db: SQLiteDatabase, operation: () => Promise<unknown>, reminderId?: string): Promise<void> {
  // Late completion is reconciled before the next native operation, without creating a request.
  await enqueueNotification(operation, reminderId ? () => reconcileSingleReminder(db, reminderId) : undefined);
}

function taskIds(request: Notifications.NotificationRequest): string[] {
  return [request.content.data?.taskId, request.identifier].filter((value): value is string => typeof value === 'string');
}
async function cancelTaskRequests(taskId: string, reminderId?: string) {
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(pending.filter((item) => taskIds(item).includes(taskId) || (reminderId && item.content.data?.reminderId === reminderId)).map((item) => Notifications.cancelScheduledNotificationAsync(item.identifier)));
  const delivered = await Notifications.getPresentedNotificationsAsync();
  await Promise.all(delivered.filter((item) => taskIds(item.request).includes(taskId) || (reminderId && item.request.content.data?.reminderId === reminderId)).map((item) => Notifications.dismissNotificationAsync(item.request.identifier)));
}
export async function scheduleReminder(db: SQLiteDatabase, reminder: Reminder, task: Task, now = new Date(), clearSnooze = false) {
  return serialize(db, async () => {
    const fresh = (await listReminders(db)).find((item) => item.id === reminder.id);
    if (!fresh) return;
    if (!clearSnooze) reminder = fresh;
    const currentTask = (await listTasks(db)).find((item) => item.id === task.id);
    if (!currentTask) { await updateSchedule(db, reminder.id, null, null, null); return; }
    task = currentTask;
    await cancelTaskRequests(task.id, reminder.id);
    if (task.deletedAt || task.status === 'completed') { await updateSchedule(db, reminder.id, null, null, null); return; }
    const permission = await getNotificationPermission();
    if (!permission.granted) { await updateSchedule(db, reminder.id, null, null); return; }
    const snoozeDate = !clearSnooze && reminder.snoozedUntil ? new Date(reminder.snoozedUntil) : null;
    const nextAt = snoozeDate ? snoozeDate.toISOString() : nextOccurrence(reminder, task.dueAt, task.dueHasTime, now, Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (!nextAt) { await updateSchedule(db, reminder.id, null, null, null); if (reminder.nextAt) await history(db, reminder.id, 'missed'); return; }
    const seconds = Math.max(1, Math.ceil((new Date(nextAt).getTime() - now.getTime()) / 1000));
    const identifier = await Notifications.scheduleNotificationAsync({ content: { title: task.title, body: task.description || 'It’s time for this task.', data: { taskId: task.id, reminderId: reminder.id }, categoryIdentifier: 'lifepilot_reminder', ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}) }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, repeats: false } });
    await updateSchedule(db, reminder.id, nextAt, identifier, null);
    await history(db, reminder.id, 'scheduled', nextAt);
  }, reminder.id);
}

async function reconcileSingleReminder(db: SQLiteDatabase, reminderId: string): Promise<void> {
  const [reminders, tasks, pending] = await Promise.all([
    listReminders(db), listTasks(db), Notifications.getAllScheduledNotificationsAsync(),
  ]);
  const reminder = reminders.find((item) => item.id === reminderId);
  if (!reminder) return;
  const task = tasks.find((item) => item.id === reminder.taskId);
  const requests = pending.map((item) => ({ identifier: item.identifier, reminderId: item.content.data?.reminderId }));
  const plan = planLateCompletion(reminder, task, requests, new Date());
  for (const identifier of plan.cancel) await Notifications.cancelScheduledNotificationAsync(identifier);
  if (plan.retainedId && plan.retainedId !== reminder.notificationId) {
    await updateSchedule(db, reminder.id, reminder.nextAt, plan.retainedId, null);
    await history(db, reminder.id, 'scheduled', reminder.nextAt ?? undefined);
  } else if (!plan.retainedId && (reminder.notificationId || reminder.status !== 'unscheduled')) {
    await updateSchedule(db, reminder.id, null, null, null);
  }
}

export async function reconcileReminders(db: SQLiteDatabase, tasks: Task[]) {
  return serialize(db, async () => {
    await configureNotificationActions();
    const reminders = await listReminders(db);
    const pending = await Notifications.getAllScheduledNotificationsAsync();
    const delivered = await Notifications.getPresentedNotificationsAsync();
    const native = (request: Notifications.NotificationRequest) => ({ identifier: request.identifier, taskId: request.content.data?.taskId, reminderId: request.content.data?.reminderId });
    const plan = planReconciliation(reminders, tasks, pending.map(native), delivered.map((item) => native(item.request)), new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
    for (const identifier of plan.cancelPending) await Notifications.cancelScheduledNotificationAsync(identifier);
    for (const identifier of plan.dismissDelivered) await Notifications.dismissNotificationAsync(identifier);
    for (const id of plan.reschedule) {
      const reminder = reminders.find((item) => item.id === id)!;
      const task = tasks.find((item) => item.id === reminder.taskId)!;
      await scheduleReminder(db, reminder, task);
    }
  });
}

export async function cancelReminder(db: SQLiteDatabase, reminder: Reminder | null) {
  if (!reminder) return;
  return serialize(db, async () => {
    await cancelTaskRequests(reminder.taskId, reminder.id);
    await updateSchedule(db, reminder.id, null, null, null);
  }, reminder.id);
}

export async function snoozeReminder(db: SQLiteDatabase, task: Task, reminder: Reminder, option: '15m' | '1h' | 'tomorrow', now = new Date()) {
  return serialize(db, async () => {
    const fresh = (await listReminders(db)).find((item) => item.id === reminder.id) ?? reminder;
    const date = snoozeTarget(option, now);
    if (fresh.snoozedUntil === date.toISOString() && fresh.nextAt === date.toISOString() && fresh.notificationId) return;
    await cancelTaskRequests(task.id, fresh.id);
    await updateSchedule(db, fresh.id, null, null, date.toISOString());
    const nextAt = date.toISOString();
    const identifier = await Notifications.scheduleNotificationAsync({ content: { title: task.title, body: task.description || 'It’s time for this task.', data: { taskId: task.id, reminderId: fresh.id }, categoryIdentifier: 'lifepilot_reminder', ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}) }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.max(1, Math.ceil((date.getTime() - now.getTime()) / 1000)), repeats: false } });
    await updateSchedule(db, fresh.id, nextAt, identifier, null);
    await history(db, fresh.id, 'snoozed', date.toISOString());
  }, reminder.id);
}

export async function verifyScheduledNotification(reminder: Reminder | null): Promise<boolean> {
  if (!reminder?.notificationId || reminder.status !== 'scheduled') return false;
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  return pending.some((item) => item.identifier === reminder.notificationId && item.content.data?.taskId === reminder.taskId && item.content.data?.reminderId === reminder.id);
}

export async function notificationDiagnostics(db: SQLiteDatabase) {
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  const delivered = await Notifications.getPresentedNotificationsAsync();
  const reminders = await listReminders(db);
  const tasks = await listTasks(db);
  const inspect = (request: Notifications.NotificationRequest) => {
    const taskId = request.content.data?.taskId;
    const reminderId = request.content.data?.reminderId;
    const task = typeof taskId === 'string' ? tasks.find((item) => item.id === taskId) : undefined;
    return { id: request.identifier, taskId, reminderId, trigger: request.trigger, taskStatus: task?.status ?? 'missing', persistedNotificationId: typeof reminderId === 'string' ? reminders.find((item) => item.id === reminderId)?.notificationId ?? 'missing' : 'missing' };
  };
  return { pending: pending.map(inspect), delivered: delivered.map((item) => inspect(item.request)) };
}
