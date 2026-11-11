import type { AssistantResponse } from './assistant-schema';
import { resolveTaskDraft, TaskDraft } from './task-draft';
import { deterministicTaskAnswer } from './task-answers';
import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';

export function handleAssistantMessage(message: string, draft: TaskDraft | null, tasks: Task[], reminders: Record<string, Reminder>, now = new Date()): { draft: TaskDraft | null; response: AssistantResponse } | null {
  const resolution = resolveTaskDraft(message, draft, now);
  if (resolution) return resolution;
  const short = message.trim();
  if (!draft && short.length > 1 && short.length <= 80 && !/[?]/.test(short) && !/^(what|show|list|when|which|why|how)\b/i.test(short)) {
    return { draft: null, response: { type: 'proposal', message: `Task: ${short}\nDue: No due date\nReminder: No reminder\nRepeat: One time`, action: { type: 'create_task', task: { title: short, description: null, category: null, priority: 'none', status: 'active', dueAt: null, dueHasTime: false }, reminder: null } } };
  }
  const answer = deterministicTaskAnswer(message, tasks, reminders, now);
  return answer ? { draft: null, response: { type: 'answer', message: answer } } : null;
}
