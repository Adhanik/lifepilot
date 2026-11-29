import { processAssistantCompletion } from './notification-action-processor';
import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { Platform } from 'react-native';
import { Reminder, nextOccurrence, snoozeTarget } from './reminder-model';
import { history, listReminders, getReminder, updateSchedule, enableFollowupScheduling } from './reminder-repository';
import type { Task } from '@/features/tasks/task-model';
import { getTask, listTasks } from '@/features/tasks/task-repository';
import { planReconciliation } from './reconciliation';
import { createSerialQueue } from './native-notification-timeout';
import { planLateCompletion } from './notification-reconciliation';
import { completeFollowupOccurrence, currentOccurrenceKey, FollowupNativeAdapter, FollowupRequest, reconcileFollowupWithAdapter, recoverRecurringOccurrence, snoozeFollowupWithAdapter, recoverFollowupDeliveries } from './followup-engine';
import { getOccurrence, listOccurrences, listPendingOccurrenceRequests, ensureOccurrence, setOccurrenceSchedule } from './followup-repository';
import { actionableIdentityIssue, diagnosticNotificationIdentity, initialNotificationContent, parseActionableNotificationIdentity, reminderNotificationActions, reminderNotificationCategory } from './notification-actions';
import { NotificationAction, processNotificationAction } from './notification-action-processor';

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldPlaySound: true, shouldSetBadge: false, shouldShowBanner: true, shouldShowList: true }) });

export async function getNotificationPermission() { return Notifications.getPermissionsAsync(); }
export async function requestNotificationPermission() { return Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false, provideAppNotificationSettings: true } }); }
export async function configureNotificationActions() {
  if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('reminders', { name: 'Task reminders', importance: Notifications.AndroidImportance.DEFAULT });
  await Notifications.setNotificationCategoryAsync(reminderNotificationCategory, [...reminderNotificationActions]);
}

const enqueueNotification = createSerialQueue();
async function serialize(db: SQLiteDatabase, operation: () => Promise<unknown>, reminderId?: string): Promise<void> {
  // Late completion is reconciled before the next native operation, without creating a request.
  await enqueueNotification(operation, reminderId ? () => reconcileSingleReminder(db, reminderId) : undefined);
}
const runInNotificationQueue = <T>(operation: () => Promise<T>) => enqueueNotification(operation);
const followupAdapter: FollowupNativeAdapter = {
  permissionGranted: async () => (await getNotificationPermission()).granted,
  pending: async () => (await Notifications.getAllScheduledNotificationsAsync()).flatMap(nativeFollowupRequest),
  schedule: async (request) => {
    const at = new Date(request.at);
    const seconds = Math.max(1, Math.ceil((at.getTime() - Date.now()) / 1000));
    const identifier = await Notifications.scheduleNotificationAsync({
      identifier: request.identifier,
      content: { title: request.title, body: request.kind === 'automatic' ? 'Still pending? Choose an action when you are ready.' : 'It’s time for this task.', data: { taskId: request.taskId, reminderId: request.reminderId, occurrenceKey: request.occurrenceKey, policyGeneration: request.generation, followupKind: request.kind, scheduledAt: request.at }, categoryIdentifier: reminderNotificationCategory, ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}) },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, repeats: false },
    });
    if (identifier !== request.identifier) throw new Error('The notification identifier could not be verified.');
  },
  cancel: (identifier) => Notifications.cancelScheduledNotificationAsync(identifier),
};
function nativeFollowupRequest(request: Notifications.NotificationRequest): FollowupRequest[] {
  const identity = parseActionableNotificationIdentity(request.content.data);
  const { followupKind, scheduledAt } = request.content.data ?? {};
  if (!identity || !['initial', 'automatic', 'snooze'].includes(String(followupKind)) || typeof scheduledAt !== 'string') return [];
  return [{ identifier: request.identifier, taskId: identity.taskId, reminderId: identity.reminderId, occurrenceKey: identity.occurrenceKey, generation: identity.policyGeneration, kind: followupKind as FollowupRequest['kind'], at: scheduledAt, title: request.content.title ?? '' }];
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
  if (reminder.occurrenceKey) {
    const current = await recoverRecurringOccurrence(db, reminder, task, followupAdapter, now);
    return reconcileFollowupWithAdapter(db, current, task, followupAdapter, now, runInNotificationQueue);
  }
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
    if (nextAt) {
      const key = reminder.recurrence === 'once' ? nextAt : reminder.occurrenceKey ?? nextAt;
      const occurrence = await ensureOccurrence(db, reminder.id, key, nextAt, now.toISOString());
      if (occurrence.status === 'pending' && !occurrence.notificationId) await setOccurrenceSchedule(db, occurrence.id, nextAt, `followup:${reminder.id}:${key}:initial`, now.toISOString(), 'initial');
      await enableFollowupScheduling(db, reminder.id, key, now.toISOString());
    }
    if (!nextAt) { await updateSchedule(db, reminder.id, null, null, null); if (reminder.nextAt) await history(db, reminder.id, 'missed'); return; }
    const seconds = Math.max(1, Math.ceil((new Date(nextAt).getTime() - now.getTime()) / 1000));
    const occurrenceKey = reminder.recurrence === 'once' ? nextAt : reminder.occurrenceKey ?? nextAt;
    const policyGeneration = reminder.policyGeneration ?? 1;
    const identifier = `followup:${reminder.id}:${occurrenceKey}:initial`;
    await Notifications.scheduleNotificationAsync({ identifier, content: { title: task.title, body: task.description || 'It’s time for this task.', ...initialNotificationContent(task.id, reminder.id, occurrenceKey, policyGeneration, nextAt), ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}) }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds, repeats: false } });
    await setOccurrenceSchedule(db, (await getOccurrence(db, reminder.id, occurrenceKey))!.id, nextAt, identifier, now.toISOString(), 'initial');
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
    await recoverFollowupDeliveries(db, followupAdapter);
    const reminders = await listReminders(db);
    const pending = await Notifications.getAllScheduledNotificationsAsync();
    const delivered = await Notifications.getPresentedNotificationsAsync();
    const native = (request: Notifications.NotificationRequest) => ({ identifier: request.identifier, taskId: request.content.data?.taskId, reminderId: request.content.data?.reminderId });
    const plan = planReconciliation(reminders, tasks, pending.map(native), delivered.map((item) => native(item.request)), new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone, await listPendingOccurrenceRequests(db));
    for (const reminder of reminders) {
      const task = tasks.find((item) => item.id === reminder.taskId);
      if (task && task.status !== 'completed') await recoverRecurringOccurrence(db, reminder, task, followupAdapter, new Date());
    }
    for (const identifier of plan.cancelPending) await Notifications.cancelScheduledNotificationAsync(identifier);
    for (const identifier of plan.dismissDelivered) await Notifications.dismissNotificationAsync(identifier);
    for (const id of plan.reschedule) {
      const reminder = reminders.find((item) => item.id === id)!;
      const task = tasks.find((item) => item.id === reminder.taskId)!;
      await scheduleReminderInQueue(db, reminder, task);
    }
  });
}

async function scheduleReminderInQueue(db: SQLiteDatabase, reminder: Reminder, task: Task): Promise<unknown> {
  if (reminder.occurrenceKey) {
    const current = await recoverRecurringOccurrence(db, reminder, task, followupAdapter, new Date());
    return reconcileFollowupWithAdapter(db, current, task, followupAdapter, new Date(), async (operation) => operation());
  }
  await cancelTaskRequests(task.id, reminder.id);
  const nextAt = reminder.snoozedUntil ?? nextOccurrence(reminder, task.dueAt, task.dueHasTime, new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (nextAt) {
    const key = reminder.recurrence === 'once' ? nextAt : reminder.occurrenceKey ?? nextAt;
    const occurrence = await ensureOccurrence(db, reminder.id, key, nextAt, new Date().toISOString());
    if (occurrence.status === 'pending' && !occurrence.notificationId) await setOccurrenceSchedule(db, occurrence.id, nextAt, 'legacy-initial', new Date().toISOString(), 'initial');
    await enableFollowupScheduling(db, reminder.id, key, new Date().toISOString());
  }
  if (task.status === 'completed' || !nextAt || !(await getNotificationPermission()).granted) { await updateSchedule(db, reminder.id, null, null, null); return; }
  const identifier = await Notifications.scheduleNotificationAsync({ content: { title: task.title, body: task.description || 'It’s time for this task.', data: { taskId: task.id, reminderId: reminder.id, occurrenceKey: reminder.occurrenceKey ?? nextAt, policyGeneration: reminder.policyGeneration ?? 1, followupKind: 'initial', scheduledAt: nextAt }, categoryIdentifier: reminderNotificationCategory, ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}) }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.max(1, Math.ceil((new Date(nextAt).getTime() - Date.now()) / 1000)), repeats: false } });
  await updateSchedule(db, reminder.id, nextAt, identifier, null);
  await history(db, reminder.id, 'scheduled', nextAt);
}

export async function cancelReminder(db: SQLiteDatabase, reminder: Reminder | null) {
  if (!reminder) return;
  return serialize(db, async () => {
    await cancelTaskRequests(reminder.taskId, reminder.id);
    await updateSchedule(db, reminder.id, null, null, null);
  }, reminder.id);
}

export async function snoozeReminder(db: SQLiteDatabase, task: Task, reminder: Reminder, option: '15m' | '1h' | 'tomorrow', now = new Date()) {
  if (reminder.occurrenceKey) return snoozeFollowupWithAdapter(db, reminder, task, snoozeTarget(option, now).toISOString(), followupAdapter, now, runInNotificationQueue);
  return serialize(db, async () => {
    const fresh = (await listReminders(db)).find((item) => item.id === reminder.id) ?? reminder;
    const date = snoozeTarget(option, now);
    if (fresh.snoozedUntil === date.toISOString() && fresh.nextAt === date.toISOString() && fresh.notificationId) return;
    await cancelTaskRequests(task.id, fresh.id);
    await updateSchedule(db, fresh.id, null, null, date.toISOString());
    const nextAt = date.toISOString();
    const identifier = await Notifications.scheduleNotificationAsync({ content: { title: task.title, body: task.description || 'It’s time for this task.', data: { taskId: task.id, reminderId: fresh.id, occurrenceKey: currentOccurrenceKey(fresh, now), policyGeneration: fresh.policyGeneration ?? 1, followupKind: 'snooze', scheduledAt: nextAt }, categoryIdentifier: reminderNotificationCategory, ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}) }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: Math.max(1, Math.ceil((date.getTime() - now.getTime()) / 1000)), repeats: false } });
    await updateSchedule(db, fresh.id, nextAt, identifier, null);
    await history(db, fresh.id, 'snoozed', date.toISOString());
  }, reminder.id);
}

export async function completeReminderOccurrence(db: SQLiteDatabase, reminder: Reminder, at: string): Promise<boolean> {
  return completeFollowupOccurrence(db, reminder.id, currentOccurrenceKey(reminder, new Date(at)), followupAdapter, at, runInNotificationQueue);
}

export async function processReminderNotificationResponse(db: SQLiteDatabase, response: Notifications.NotificationResponse, now = new Date()) {
  const action = response.actionIdentifier as NotificationAction;
  if (!['done', 'snooze15', 'stillPending'].includes(action)) return null;
  const data = response.notification.request.content.data;
  const identity = parseActionableNotificationIdentity(data);
  if (!identity) return { status: 'ignored' as const, message: `This reminder cannot be verified (${actionableIdentityIssue(data)}). Open the task to review its current state.` };
  return processNotificationAction(db, response.notification.request.identifier, action, identity, followupAdapter, now, runInNotificationQueue);
}

export async function processReminderActionInApp(db: SQLiteDatabase, taskId: string, action: NotificationAction, now = new Date()) {
  const [reminder, task] = await Promise.all([getReminder(db, taskId), getTask(db, taskId)]);
  if (!reminder || !task) return { status: 'ignored' as const, message: 'This task is no longer available. No changes were made.' };
  if (reminder.recurrence !== 'once') {
    const current = await recoverRecurringOccurrence(db, reminder, task, followupAdapter, now);
    const key = current.occurrenceKey ?? now.toISOString();
    const occurrence = await ensureOccurrence(db, current.id, key, current.nextAt ?? task.dueAt ?? key, now.toISOString());
    return processNotificationAction(db, `inapp:${taskId}:${key}`, action, { taskId, reminderId: current.id, occurrenceKey: key, policyGeneration: current.policyGeneration ?? 1 }, followupAdapter, now, runInNotificationQueue);
  }
  const key = reminder.snoozedUntil && new Date(reminder.snoozedUntil) <= now ? reminder.snoozedUntil : currentOccurrenceKey({ ...reminder, nextAt: reminder.nextAt ?? task.dueAt ?? now.toISOString() }, now);
  const occurrence = await ensureOccurrence(db, reminder.id, key, reminder.nextAt ?? task.dueAt ?? key, now.toISOString());
  return processNotificationAction(db, `inapp:${taskId}:${key}`, action, { taskId, reminderId: reminder.id, occurrenceKey: key, policyGeneration: reminder.policyGeneration ?? 1 }, followupAdapter, now, runInNotificationQueue);
}

export async function verifyScheduledNotification(reminder: Reminder | null, db?: SQLiteDatabase): Promise<boolean> {
  if (db && reminder?.occurrenceKey && reminder.notificationId && reminder.status === 'scheduled') {
    const pendingLegacy = await Notifications.getAllScheduledNotificationsAsync();
    if (pendingLegacy.some((request) => request.identifier === reminder.notificationId)) return true;
  }
  if (db && reminder?.occurrenceKey) {
    const occurrences = await listOccurrences(db);
    const pending = await followupAdapter.pending();
    return occurrences.some((occurrence) => occurrence.reminderId === reminder.id && occurrence.status === 'pending' && occurrence.notificationId && pending.some((request) => request.identifier === occurrence.notificationId && request.occurrenceKey === occurrence.key));
  }
  if (!reminder?.notificationId || reminder.status !== 'scheduled') return false;
  const pending = await Notifications.getAllScheduledNotificationsAsync();
  return pending.some((item) => item.identifier === reminder.notificationId && item.content.data?.taskId === reminder.taskId && item.content.data?.reminderId === reminder.id);
}

export async function lastNotificationActionDiagnostics() {
  const response = await Notifications.getLastNotificationResponseAsync();
  if (!response) return null;
  return { action: response.actionIdentifier, requestId: response.notification.request.identifier, ...diagnosticNotificationIdentity(response.notification.request.content.data), rejection: actionableIdentityIssue(response.notification.request.content.data) };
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

// Assistant proposals carry a fixed occurrence identity across confirmation and retries.
export async function completeAssistantOccurrence(db: SQLiteDatabase, taskId: string, key: string) {
  return processAssistantCompletion(db, taskId, key, followupAdapter, new Date(), runInNotificationQueue);
}
