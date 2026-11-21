import type { AssistantResponse } from './assistant-schema';
import { resolveTaskDraft, TaskDraft } from './task-draft';
import { deterministicTaskAnswer } from './task-answers';
import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';

import { resolveTaskEdit } from './task-edit';
import { detectNameAmbiguity, formatNameAmbiguityMessage } from './intent-ambiguity';

export function handleAssistantMessage(message: string, draft: TaskDraft | null, tasks: Task[], reminders: Record<string, Reminder>, now = new Date()): { draft: TaskDraft | null; response: AssistantResponse } | null {
  const edit = resolveTaskEdit(message, tasks, reminders, now);
  if (edit) return { draft: null, response: edit };
  let resolution = resolveTaskDraft(message, draft, now);
  if (!resolution && !draft && /\b(tomorrow|today|tonight|next week|next weekend|saturday|sunday|monday|tuesday|wednesday|thursday|friday|every|daily|weekly)\b/i.test(message)) {
    resolution = resolveTaskDraft(`I need to ${message}`, draft, now);
  }
  if (resolution) return resolution;
  const answer = deterministicTaskAnswer(message, tasks, reminders, now);
  if (answer) return { draft: null, response: { type: 'answer', message: answer } };
  const short = message.trim();
  if (!draft && (/\b(?:today|tomorrow|tonight|next week|next weekend|every|daily|weekly|monthly|monday|tuesday|wednesday|thursday|friday|saturday|sunday|noon|midday|midnight|in\s+\d+\s+(?:minutes?|hours?|days?|weeks?|months?))\b/i.test(short) || /^(?:remind\b)/i.test(short))) {
    const parsed = resolveTaskDraft(short.startsWith('Remind me in ') ? `I need to ${short.replace(/^Remind me\s+to\s+/i, '')}` : short, null, now);
    if (parsed) return parsed;
  }
  if (!draft && short.length > 1 && short.length <= 80 && !/[?]/.test(short) && !/^(what|show|list|when|which|why|how)\b/i.test(short)) {
    const parsed = resolveTaskDraft(`I need to ${short}`, null, now);
    if (parsed && parsed.draft?.title && (parsed.draft.dayPreference || parsed.draft.time.kind !== 'missing')) return parsed;
  }
  if (!draft && short.length > 1 && short.length <= 80 && !/[?]/.test(short) && !/^(what|show|list|when|which|why|how)\b/i.test(short)) {
    if (/^(?:save|note|idea)\b/i.test(short)) return { draft: null, response: { type: 'proposal', message: `Task: ${short}\nDue: No due date\nReminder: No reminder\nRepeat: One time`, action: { type: 'create_task', task: { title: short, description: null, category: null, priority: 'none', status: 'active', dueAt: null, dueHasTime: false }, reminder: null } } };
    const pending: TaskDraft = { title: short, dueAt: null, dayPreference: null, weekday: null, time: { kind: 'missing' }, reminderRequested: true, recurrence: 'once', provenance: 'missing' };
    const ambiguity = detectNameAmbiguity(short, tasks);
    const clarificationMessage = ambiguity ? formatNameAmbiguityMessage(ambiguity, short) : `When should I remind you about ${short}?`;
    return { draft: pending, response: { type: 'clarification', message: clarificationMessage } };
  }
  return null;
}
