import type { AssistantAction } from './assistant-schema';
import type { Task, TaskInput, TaskStatus } from '@/features/tasks/task-model';
import type { ReminderInput } from '@/features/reminders/reminder-model';

type Services = {
  tasks: Task[];
  saveTask: (input: TaskInput, id?: string, reminder?: ReminderInput | null, taskId?: string, options?: {expectedRevision?: number}) => Promise<{ taskId: string; reminderScheduled: boolean | null }>;
  changeStatus: (id: string, status: TaskStatus, occurrenceKey?: string, assistantRequest?: boolean, expectedRevision?: number) => Promise<void>;
  removeTask: (id: string, expectedRevision?: number) => Promise<void>;
  snooze: (taskId: string, option: '15m' | '1h' | 'tomorrow') => Promise<void>;
  expectedRevision?: number;
  requireRevision?: boolean;
  createdTaskId?: string;
  claim: () => Promise<boolean>;
};
export async function executeConfirmedAction(action: AssistantAction, services: Services): Promise<{ executed: boolean; reminderScheduled: boolean | null; taskId?: string }> {
  if (action.type !== 'create_task' && !services.tasks.some((task) => task.id === action.taskId)) throw new Error('This task changed since the proposal. No changes were made.');
  const target = action.type === 'create_task' ? action.linkedTaskId : action.taskId;
  if(target && (services.requireRevision || services.expectedRevision !== undefined) && (services.expectedRevision === undefined || services.tasks.find(task=>task.id===target)?.revision !== services.expectedRevision))throw new Error('This task changed since the proposal. Please request the change again.');
  if (!await services.claim()) return { executed: false, reminderScheduled: null };
  let reminderScheduled: boolean | null = null;
  let taskId: string | undefined;
  if (action.type === 'create_task') { const result = await services.saveTask(action.task, action.linkedTaskId, action.reminder, services.createdTaskId, {expectedRevision:services.expectedRevision}); reminderScheduled = result.reminderScheduled; taskId = result.taskId; }
  if (action.type === 'update_task') { await services.saveTask(action.task, action.taskId, action.reminder, undefined, {expectedRevision:services.expectedRevision}); taskId = action.taskId; }
  if (action.type === 'set_status') await services.changeStatus(action.taskId, action.status, action.occurrenceKey, true, services.expectedRevision);
  if (action.type === 'delete_task') await services.removeTask(action.taskId, services.expectedRevision);
  if (action.type === 'snooze') await services.snooze(action.taskId, action.option);
  if (action.type === 'cancel_reminder') { const task = services.tasks.find((item) => item.id === action.taskId); if (task) await services.saveTask(task, task.id, null, undefined, {expectedRevision:services.expectedRevision}); }
  return { executed: true, reminderScheduled, taskId };
}
