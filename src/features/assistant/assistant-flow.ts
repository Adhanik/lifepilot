import type { AssistantResponse } from './assistant-schema';
import { resolveTaskDraft, TaskDraft } from './task-draft';
import { deterministicTaskAnswer } from './task-answers';
import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';

export function handleAssistantMessage(message: string, draft: TaskDraft | null, tasks: Task[], reminders: Record<string, Reminder>, now = new Date()): { draft: TaskDraft | null; response: AssistantResponse } | null {
  const resolution = resolveTaskDraft(message, draft, now);
  if (resolution) return resolution;
  const answer = deterministicTaskAnswer(message, tasks, reminders, now);
  return answer ? { draft: null, response: { type: 'answer', message: answer } } : null;
}
