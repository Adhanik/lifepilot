import type { AssistantResponse } from './assistant-schema';
import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';
import { resolveTaskDraft } from './task-draft';
import { normalizeTaskTitle } from './duplicate-detection';
import { parseCompletionCommand, CompletionTarget } from './completion-intent';
import type { StoredOccurrence } from '@/features/reminders/followup-repository';

function formatMultiMatch(matches: Task[], query: string): string {
  const list = matches.slice(0, 4).map((t, i) => {
    const due = t.dueAt ? ` (${new Date(t.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})` : '';
    return `${i + 1}. ${t.title}${due}`;
  }).join('\n');
  return `More than one task matches "${query}":\n${list}${matches.length > 4 ? `\n... and ${matches.length - 4} more` : ''}\n\nNothing was changed. Send your request again with the full title of the one you mean, for example: "${matches[0].title}".`;
}

export function resolveTaskEdit(message: string, tasks: Task[], reminders: Record<string, Reminder>, now = new Date(), occurrences: StoredOccurrence[] = []): AssistantResponse | null {
  const cancel = message.match(/cancel\s+(?:my\s+)?(.+?)\s+reminder$/i);
  const move = message.match(/^(?:move|change|reschedule)\s+(?:my\s+)?(.+)\s+to\s+(.+)$/i);
  const rename = message.match(/rename\s+(?:my\s+)?(.+?)\s+(?:reminder\s+)?to\s+(.+)$/i);
  const earlier = message.match(/remind\s+me\s+(\d+)\s+minutes?\s+earlier\s+instead/i);
  const completion = parseCompletionCommand(message);
  const markStatus = message.match(/^(?:please\s+)?(?:mark|make)\s+(?:my\s+)?(.+?)\s+as\s+(waiting|active)[.!?]?\s*$/i);
  const setPrio = message.match(/^(?:please\s+)?(?:set|change)\s+(?:my\s+)?(.+?)\s+(?:task\s+)?priority\s+to\s+(high|medium|low|none)[.!?]?\s*$/i);

  if (earlier) return { type: 'clarification', message: `A ${earlier[1]}-minute offset is not supported by the current reminder settings. Choose 15 minutes, 1 hour, or a custom reminder time.` };
  if (!cancel && !move && !rename && !completion && !markStatus && !setPrio) return null;

  let queryText: string | null = null;
  let intent = '';
  let occurrenceTarget: CompletionTarget | null = null;
  let newStatus: 'active' | 'waiting' | 'completed' | null = null;
  let newPriority: 'none' | 'low' | 'medium' | 'high' | null = null;

  // Anchored status/priority patterns are checked first so the unanchored "change"/"move" pattern cannot capture them.
  if (completion) { queryText = completion.query; intent = 'complete'; }
  else if (markStatus) { queryText = markStatus[1]?.trim() ?? null; newStatus = markStatus[2].toLowerCase() as 'active' | 'waiting'; intent = 'status'; }
  else if (setPrio) { queryText = setPrio[1]?.trim() ?? null; newPriority = setPrio[2].toLowerCase() as 'none' | 'low' | 'medium' | 'high'; intent = 'priority'; }
  else if (cancel) { queryText = cancel[1]?.trim() ?? null; intent = 'cancel'; }
  else if (move) { queryText = move[1]?.trim() ?? null; intent = 'move'; }
  else if (rename) { queryText = rename[1]?.trim() ?? null; intent = 'rename'; }

  const active = tasks.filter(t => !t.deletedAt && t.status !== 'completed');
  if (completion?.qualifiedQuery && queryText) {
    const rawTitleMatches = active.filter(t => normalizeTaskTitle(t.title) === normalizeTaskTitle(queryText!));
    if (!rawTitleMatches.length) {
      queryText = completion.qualifiedQuery;
      occurrenceTarget = completion.target;
    }
  }
  if (queryText) queryText = queryText.replace(/\s+(?:task|reminder)$/i, '').trim();
  if (queryText && !normalizeTaskTitle(queryText)) return { type: 'clarification', message: 'Which task do you mean? Include its title.' };
  let candidates = queryText
    ? active.filter(t => normalizeTaskTitle(t.title).includes(normalizeTaskTitle(queryText!)))
    : active.filter(t => !!reminders[t.id]);

  const exact = candidates.filter(t => normalizeTaskTitle(t.title) === normalizeTaskTitle(queryText ?? ''));
  if (exact.length) candidates = exact;
  if (candidates.length !== 1) return { type: 'clarification', message: candidates.length ? formatMultiMatch(candidates, queryText ?? 'that') : 'I could not find that active task.' };

  const task = candidates[0];
  const reminder = reminders[task.id] ?? null;

  if (intent === 'cancel') return { type: 'proposal', message: `Cancel the notification for "${task.title}"?\nThe task itself will remain saved.`, action: { type: 'cancel_reminder', taskId: task.id } };
  if (intent === 'complete') {
    if (occurrenceTarget && occurrenceTarget !== 'today') {
      return { type: 'clarification', message: `I can only complete today’s occurrence here. Open the task to review a ${occurrenceTarget === 'yesterday' ? 'historical' : 'future'} occurrence. Nothing was changed.` };
    }
    if (reminder && reminder.recurrence !== 'once') {
      const completed = alreadyCompletedMessage(task, reminder, occurrences, now);
      if (completed) return { type: 'answer', message: completed };
      const key = reminder.occurrenceKey;
      if (!key || Number.isNaN(Date.parse(key)) || new Date(key).toDateString() !== now.toDateString()) {
        return { type: 'clarification', message: 'I cannot identify today’s occurrence safely. Open the reminder to review the occurrence you want to complete.' };
      }
      return { type: 'proposal', message: `Complete "${task.title}" for ${new Date(key).toLocaleString()}? The recurring series continues.`, action: { type: 'set_status', taskId: task.id, status: 'completed', occurrenceKey: key } };
    }
    return { type: 'proposal', message: `Mark "${task.title}" as completed?`, action: { type: 'set_status', taskId: task.id, status: 'completed' } };
  }

  if (intent === 'status' && newStatus) return { type: 'proposal', message: `Mark "${task.title}" as ${newStatus}?`, action: { type: 'set_status', taskId: task.id, status: newStatus } };
  if (intent === 'priority' && newPriority) return { type: 'proposal', message: `Set "${task.title}" priority to ${newPriority}?`, action: { type: 'update_task', taskId: task.id, task: { ...task, priority: newPriority }, reminder } };
  if (intent === 'rename') return { type: 'proposal', message: `Title: ${task.title}\nNew title: ${rename![2].trim()}`, action: { type: 'update_task', taskId: task.id, task: { ...task, title: rename![2].trim() }, reminder } };
  if (intent === 'move') {
    if (reminder?.recurrence && reminder.recurrence !== 'once') return { type: 'clarification', message: 'This changes the entire recurring series; individual occurrence exceptions are not supported. Confirm in the task editor if you want to change the whole series.' };
    // Only the parsed date/time is used. A placeholder title keeps "tomorrow at 4 PM" from parsing to an empty title.
    const parsed = resolveTaskDraft(`Remind me to reschedule ${move![2]}`, null, now);
    if (!parsed || parsed.response.type !== 'proposal' || parsed.response.action.type !== 'create_task' || !parsed.response.action.task.dueAt) return { type: 'clarification', message: 'Choose an exact new date and time.' };
    if (task.dueHasTime && task.dueAt && Date.parse(task.dueAt) === Date.parse(parsed.response.action.task.dueAt)) {
      return { type: 'answer', message: `"${task.title}" is already scheduled for ${new Date(task.dueAt).toLocaleString()}. No changes were made.` };
    }
    return { type: 'proposal', message: `${task.title}\nPrevious: ${task.dueAt ? new Date(task.dueAt).toLocaleString() : 'No due date'}\nNew: ${new Date(parsed.response.action.task.dueAt).toLocaleString()}`, action: { type: 'update_task', taskId: task.id, task: { ...task, dueAt: parsed.response.action.task.dueAt, dueHasTime: true }, reminder } };
  }
  return null;
}

function alreadyCompletedMessage(task: Task, reminder: Reminder, occurrences: StoredOccurrence[], now: Date): string | null {
  const todays = occurrences.filter((occurrence) => {
    const scheduled = new Date(occurrence.scheduledAt);
    return occurrence.reminderId === reminder.id && occurrence.key === occurrence.scheduledAt && !Number.isNaN(scheduled.getTime()) && scheduled.toDateString() === now.toDateString();
  });
  if (todays.length !== 1 || todays[0].status !== 'completed') return null;

  let message = `You’ve already completed ${task.title} for today.`;
  const nextAt = reminder.nextAt;
  const nextIsPending = !!nextAt && occurrences.some((occurrence) => occurrence.reminderId === reminder.id && occurrence.key === nextAt && occurrence.status === 'pending');
  if (nextAt && nextAt !== todays[0].key && nextIsPending && reminder.occurrenceKey === nextAt && reminder.status === 'scheduled' && reminder.notificationId && !Number.isNaN(Date.parse(nextAt)) && new Date(nextAt) > now) {
    message += ` Your next reminder is ${new Date(nextAt).toLocaleString()}.`;
  }
  return message;
}
