import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, AppState } from 'react-native';
import { createTask, deleteTask, getTask, listTasks, setTaskStatus, updateTask } from './task-repository';
import { Task, TaskInput, TaskStatus } from './task-model';
import { prepareTaskInput, reminderRequiresReschedule } from './task-utils';
import { getReminder, listReminders, saveReminder, history } from '@/features/reminders/reminder-repository';
import { cancelReminder, completeReminderOccurrence, processReminderActionInApp, completeAssistantOccurrence, processReminderNotificationResponse, reconcileReminders, scheduleReminder, snoozeReminder, verifyScheduledNotification } from '@/features/reminders/notification-service';
import { settleNativeNotification } from '@/features/reminders/native-notification-timeout';
import { getFollowupSettings, saveFollowupSettings } from '@/features/reminders/followup-repository';
import { defaultFollowupSettings, FollowupSettings } from '@/features/reminders/followup-policy';
import type { Reminder, ReminderInput } from '@/features/reminders/reminder-model';
import type { NotificationActionResult } from '@/features/reminders/notification-action-processor';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

type TaskContextValue = {
  tasks: Task[];
  error: string | null;
  reminders: Record<string, Reminder>;
  followupSettings: FollowupSettings;
  updateFollowupSettings: (settings: FollowupSettings) => Promise<void>;
  saveTask: (input: TaskInput, id?: string, reminder?: ReminderInput | null, newTaskId?: string) => Promise<{ taskId: string; reminderScheduled: boolean | null }>;
  changeStatus: (id: string, status: TaskStatus, occurrenceKey?: string, assistantRequest?: boolean) => Promise<void>;
  removeTask: (id: string) => Promise<void>;
  snooze: (taskId: string, option: '15m' | '1h' | 'tomorrow') => Promise<void>;
  actOnReminder: (taskId: string, action: 'done' | 'snooze15' | 'stillPending') => Promise<NotificationActionResult>;
};

const TaskContext = createContext<TaskContextValue | null>(null);

// Hermes in Expo Go does not provide crypto.randomUUID(). IDs are local, not secrets.
function createTaskId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    const value = character === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}


export function TaskProvider({ children }: PropsWithChildren) {
  const db = useSQLiteContext();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [reminders, setReminders] = useState<Record<string, Reminder>>({});
  const [followupSettings, setFollowupSettings] = useState<FollowupSettings>(defaultFollowupSettings);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      const nextTasks = await listTasks(db);
      setTasks(nextTasks);
      setReminders(Object.fromEntries((await listReminders(db)).map((item) => [item.taskId, item])));
      setFollowupSettings(await getFollowupSettings(db));
      setError(null);
      return nextTasks;
    } catch {
      setError('Your tasks could not be loaded. Please reopen LifePilot to try again. Your saved data has not been changed.');
      throw new Error('Tasks could not be refreshed.');
    }
  }, [db]);


  useEffect(() => {
    void listTasks(db).then(async (loaded) => {
      await reconcileReminders(db, loaded);
      await refresh();
    }).catch(() => undefined);
  }, [db, refresh]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void reconcileReminders(db, tasks).then(refresh).catch(() => undefined);
    });
    return () => subscription.remove();
  }, [db, tasks, refresh]);

  useEffect(() => {
    const inFlight = new Set<string>();
    let cancelled = false;
    const handle = async (event: Notifications.NotificationResponse | null) => {
      if (!event) return;
      const requestKey = `${event.notification.request.identifier}:${event.actionIdentifier}`;
      if (inFlight.has(requestKey)) return;
      inFlight.add(requestKey);
      try {
        const result = await processReminderNotificationResponse(db, event);
        if (cancelled) return;
        if (!result) {
          const taskId = event.notification.request.content.data?.taskId;
          if (typeof taskId === 'string') router.push(`/tasks/${taskId}`);
          return;
        }
        if (result.status === 'processed') await refresh();
        if (cancelled) return;
        Alert.alert(result.status === 'processed' ? 'Reminder updated' : 'Reminder not changed', result.message);
      } catch {
        if (!cancelled) Alert.alert('Reminder not updated', 'The action could not be saved. Open LifePilot and try again. No success has been recorded.');
      } finally {
        inFlight.delete(requestKey);
      }
    };
    const received = Notifications.addNotificationReceivedListener(() => {
      void reconcileReminders(db, tasks).then(refresh).catch(() => undefined);
    });
    // Both paths feed the same durable processor; SQLite, not JS listener lifetime, is authoritative.
    void Notifications.getLastNotificationResponseAsync().then(handle).catch(() => {
      if (!cancelled) Alert.alert('Reminder not updated', 'The notification action could not be loaded. Reopen the task to review its reminder.');
    });
    const response = Notifications.addNotificationResponseReceivedListener((event) => { void handle(event); });
    return () => { cancelled = true; response.remove(); received.remove(); };
  }, [db, refresh]);

  const saveTask = useCallback(async (input: TaskInput, id?: string, reminderInput?: ReminderInput | null, newTaskId?: string) => {
    const cleanInput = prepareTaskInput(input);
    const timestamp = new Date().toISOString();
    const taskId = id ?? newTaskId ?? createTaskId();
    const existing = await getTask(db, taskId);
    if (id && !existing) throw new Error('This task no longer exists. No changes were made.');
    if (!id && existing) {
      const refreshed = await refresh();
      if (!refreshed.some((task) => task.id === taskId)) throw new Error('The saved task did not appear in the refreshed task list.');
      return { taskId: existing.id, reminderScheduled: await verifyScheduledNotification(await getReminder(db, taskId), db) };
    }
    const oldReminder = await getReminder(db, taskId);
    const oldTask = id ? await getTask(db, taskId) : null;
    if (id) await updateTask(db, id, cleanInput, timestamp);
    else await createTask(db, taskId, cleanInput, timestamp);
    let reminderScheduled: boolean | null = reminderInput ? false : null;
    if (reminderInput !== undefined) {
      if (oldTask && oldReminder && reminderRequiresReschedule(oldTask, cleanInput, oldReminder, reminderInput)) await cancelReminder(db, oldReminder);
      else if (oldReminder && !oldTask && reminderRequiresReschedule({ ...cleanInput, id: taskId } as Task, cleanInput, oldReminder, reminderInput)) await cancelReminder(db, oldReminder);
      const reminder = await saveReminder(db, taskId, reminderInput);
      if (reminder && reminderInput) {
        try { await scheduleReminder(db, reminder, { ...cleanInput, id: taskId } as Task); }
        catch { reminderScheduled = false; }
        const saved = await getReminder(db, taskId);
        try { reminderScheduled = await settleNativeNotification(verifyScheduledNotification(saved, db), false); } catch { reminderScheduled = false; }
      }
    }
    const persisted = await getTask(db, taskId);
    if (!persisted) throw new Error('The task could not be verified after saving.');
    const refreshed = await refresh();
    if (!refreshed.some((task) => task.id === taskId)) throw new Error('The saved task did not appear in the refreshed task list.');
    return { taskId, reminderScheduled };
  }, [db, reminders, refresh]);

  const changeStatus = useCallback(async (id: string, status: TaskStatus, occurrenceKey?: string, assistantRequest = false) => {
    const reminder = await getReminder(db, id);
    const timestamp = new Date().toISOString();
    if (assistantRequest && status === 'completed' && (occurrenceKey || reminder && reminder.recurrence !== 'once')) {
      if (!occurrenceKey || !reminder || reminder.recurrence === 'once') throw new Error('The recurring occurrence changed. Please request completion again.');
      await completeAssistantOccurrence(db, id, occurrenceKey);
      await refresh();
      return;
    }
    if (status === 'completed' && reminder?.occurrenceKey && reminder.recurrence !== 'once') {
      await completeReminderOccurrence(db, reminder, timestamp);
      await refresh();
      return;
    }
    await setTaskStatus(db, id, status, timestamp);
    if (reminder) {
      if (status === 'completed' && reminder.recurrence === 'once') await cancelReminder(db, reminder);
      else {
        const task = (await listTasks(db)).find((item) => item.id === id);
        if (task) await scheduleReminder(db, reminder, task);
      }
      await history(db, reminder.id, status === 'completed' ? 'completed' : 'reopened');
    }
    await refresh();
  }, [db, refresh]);

  const removeTask = useCallback(async (id: string) => {
    await cancelReminder(db, await getReminder(db, id));
    await deleteTask(db, id, new Date().toISOString());
    await refresh();
  }, [db, refresh]);

  const snooze = useCallback(async (taskId: string, option: '15m' | '1h' | 'tomorrow') => {
    const reminder = await getReminder(db, taskId);
    const task = (await listTasks(db)).find((item) => item.id === taskId);
    if (reminder && task) await snoozeReminder(db, task, reminder, option);
    await refresh();
  }, [db, tasks, refresh]);

  const actOnReminder = useCallback(async (taskId: string, action: 'done' | 'snooze15' | 'stillPending') => {
    const result = await processReminderActionInApp(db, taskId, action);
    await refresh();
    return result;
  }, [db, refresh]);

  const updateFollowupSettings = useCallback(async (settings: FollowupSettings) => {
    await saveFollowupSettings(db, settings);
    setFollowupSettings(settings);
    await reconcileReminders(db, await listTasks(db));
    await refresh();
  }, [db, refresh]);

  const value = useMemo(() => ({ tasks, reminders, followupSettings, updateFollowupSettings, error, saveTask, changeStatus, removeTask, snooze, actOnReminder }), [tasks, reminders, followupSettings, updateFollowupSettings, error, saveTask, changeStatus, removeTask, snooze, actOnReminder]);
  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>;
}

export function useTasks(): TaskContextValue {
  const value = useContext(TaskContext);
  if (!value) throw new Error('useTasks must be used inside TaskProvider');
  return value;
}
