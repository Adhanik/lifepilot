import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { AppState } from 'react-native';
import { createTask, deleteTask, getTask, listTasks, setTaskStatus, updateTask } from './task-repository';
import { Task, TaskInput, TaskStatus } from './task-model';
import { prepareTaskInput } from './task-utils';
import { getReminder, listReminders, saveReminder, history } from '@/features/reminders/reminder-repository';
import { cancelReminder, reconcileReminders, scheduleReminder, snoozeReminder, verifyScheduledNotification } from '@/features/reminders/notification-service';
import { settleNativeNotification } from '@/features/reminders/native-notification-timeout';
import type { Reminder, ReminderInput } from '@/features/reminders/reminder-model';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';

type TaskContextValue = {
  tasks: Task[];
  error: string | null;
  reminders: Record<string, Reminder>;
  saveTask: (input: TaskInput, id?: string, reminder?: ReminderInput | null, newTaskId?: string) => Promise<{ taskId: string; reminderScheduled: boolean | null }>;
  changeStatus: (id: string, status: TaskStatus) => Promise<void>;
  removeTask: (id: string) => Promise<void>;
  snooze: (taskId: string, option: '15m' | '1h' | 'tomorrow') => Promise<void>;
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
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      const nextTasks = await listTasks(db);
      setTasks(nextTasks);
      setReminders(Object.fromEntries((await listReminders(db)).map((item) => [item.taskId, item])));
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
    const handled = new Set<string>();
    const handle = (event: Notifications.NotificationResponse | null) => {
      const taskId = event?.notification.request.content.data?.taskId;
      if (!event || typeof taskId !== 'string') return;
      const action = event.actionIdentifier;
      const requestId = event.notification.request.identifier;
      if (handled.has(requestId)) return;
      handled.add(requestId);
      void (async () => {
        const reminder = await getReminder(db, taskId);
        const task = (await listTasks(db)).find((item) => item.id === taskId);
        if (action === 'complete') await changeStatus(taskId, 'completed');
        else if (action === 'snooze15') await snooze(taskId, '15m');
        else if (action === 'snooze1h') await snooze(taskId, '1h');
        else if (action === 'snoozeTomorrow') await snooze(taskId, 'tomorrow');
        else {
          if (reminder && reminder.recurrence !== 'once' && task && task.status !== 'completed') await scheduleReminder(db, reminder, task, new Date(), true);
          router.push(`/tasks/${taskId}`);
        }
        await refresh();
      })().catch(() => setError('A notification action could not be completed. Reopen the task to review its reminder.'));
    };
    void Notifications.getLastNotificationResponseAsync().then(handle);
    const response = Notifications.addNotificationResponseReceivedListener(handle);
    const received = Notifications.addNotificationReceivedListener((event) => {
      const taskId = event.request.content.data?.taskId;
      if (typeof taskId !== 'string') return;
      void getReminder(db, taskId).then(async (reminder) => {
        if (!reminder) { await reconcileReminders(db, await listTasks(db)); await refresh(); return; }
        const task = (await listTasks(db)).find((item) => item.id === taskId);
        if (task && reminder.recurrence !== 'once' && task.status !== 'completed') await scheduleReminder(db, reminder, task);
        else if (task?.status === 'completed') await cancelReminder(db, reminder);
        await refresh();
      });
    });
    return () => { response.remove(); received.remove(); };
  }, [db]);

  const saveTask = useCallback(async (input: TaskInput, id?: string, reminderInput?: ReminderInput | null, newTaskId?: string) => {
    const cleanInput = prepareTaskInput(input);
    const timestamp = new Date().toISOString();
    const taskId = id ?? newTaskId ?? createTaskId();
    const existing = await getTask(db, taskId);
    if (id && !existing) throw new Error('This task no longer exists. No changes were made.');
    if (!id && existing) {
      const refreshed = await refresh();
      if (!refreshed.some((task) => task.id === taskId)) throw new Error('The saved task did not appear in the refreshed task list.');
      return { taskId: existing.id, reminderScheduled: await verifyScheduledNotification(await getReminder(db, taskId)) };
    }
    const oldReminder = await getReminder(db, taskId);
    if (id) await updateTask(db, id, cleanInput, timestamp);
    else await createTask(db, taskId, cleanInput, timestamp);
    let reminderScheduled: boolean | null = reminderInput ? false : null;
    if (reminderInput !== undefined) {
      if (oldReminder) await cancelReminder(db, oldReminder);
      const reminder = await saveReminder(db, taskId, reminderInput);
      if (reminder && reminderInput) {
        try { await scheduleReminder(db, reminder, { ...cleanInput, id: taskId } as Task); }
        catch { reminderScheduled = false; }
        const saved = await getReminder(db, taskId);
        try { reminderScheduled = await settleNativeNotification(verifyScheduledNotification(saved), false); } catch { reminderScheduled = false; }
      }
    }
    const persisted = await getTask(db, taskId);
    if (!persisted) throw new Error('The task could not be verified after saving.');
    const refreshed = await refresh();
    if (!refreshed.some((task) => task.id === taskId)) throw new Error('The saved task did not appear in the refreshed task list.');
    return { taskId, reminderScheduled };
  }, [db, reminders, refresh]);

  const changeStatus = useCallback(async (id: string, status: TaskStatus) => {
    const reminder = await getReminder(db, id);
    await setTaskStatus(db, id, status, new Date().toISOString());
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

  const value = useMemo(() => ({ tasks, reminders, error, saveTask, changeStatus, removeTask, snooze }), [tasks, reminders, error, saveTask, changeStatus, removeTask, snooze]);
  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>;
}

export function useTasks(): TaskContextValue {
  const value = useContext(TaskContext);
  if (!value) throw new Error('useTasks must be used inside TaskProvider');
  return value;
}
