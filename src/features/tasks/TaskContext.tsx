import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { createTask, deleteTask, listTasks, setTaskStatus, updateTask } from './task-repository';
import { Task, TaskInput, TaskStatus } from './task-model';
import { prepareTaskInput } from './task-utils';

type TaskContextValue = {
  tasks: Task[];
  error: string | null;
  saveTask: (input: TaskInput, id?: string) => Promise<void>;
  changeStatus: (id: string, status: TaskStatus) => Promise<void>;
  removeTask: (id: string) => Promise<void>;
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
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      setTasks(await listTasks(db));
      setError(null);
    } catch {
      setError('Your tasks could not be loaded. Please reopen LifePilot to try again. Your saved data has not been changed.');
      throw new Error('Tasks could not be refreshed.');
    }
  }, [db]);

  useEffect(() => { void refresh(); }, [refresh]);

  const saveTask = useCallback(async (input: TaskInput, id?: string) => {
    const cleanInput = prepareTaskInput(input);
    const timestamp = new Date().toISOString();
    if (id) await updateTask(db, id, cleanInput, timestamp);
    else await createTask(db, createTaskId(), cleanInput, timestamp);
    await refresh();
  }, [db, refresh]);

  const changeStatus = useCallback(async (id: string, status: TaskStatus) => {
    await setTaskStatus(db, id, status, new Date().toISOString());
    await refresh();
  }, [db, refresh]);

  const removeTask = useCallback(async (id: string) => {
    await deleteTask(db, id, new Date().toISOString());
    await refresh();
  }, [db, refresh]);

  const value = useMemo(() => ({ tasks, error, saveTask, changeStatus, removeTask }), [tasks, error, saveTask, changeStatus, removeTask]);
  return <TaskContext.Provider value={value}>{children}</TaskContext.Provider>;
}

export function useTasks(): TaskContextValue {
  const value = useContext(TaskContext);
  if (!value) throw new Error('useTasks must be used inside TaskProvider');
  return value;
}
