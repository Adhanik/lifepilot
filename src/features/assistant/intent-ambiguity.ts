import type { Task } from '@/features/tasks/task-model';
import { normalizeTaskTitle } from './duplicate-detection';

/**
 * Words that look like names but are common words, temporal markers, or commands to exclude
 * from candidate name extraction.
 */
const COMMON_WORDS = new Set([
  'remind', 'reminder', 'task', 'today', 'tomorrow', 'morning', 'evening', 'tonight',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december', 'next', 'this', 'last', 'every',
  'daily', 'weekly', 'monthly', 'annual', 'recurring', 'once', 'call', 'meet',
  'email', 'check', 'buy', 'get', 'go', 'do', 'make', 'send', 'write', 'review',
  'schedule', 'book', 'cancel', 'move', 'reschedule', 'finish', 'complete', 'start',
  'am', 'pm', 'at', 'in', 'on', 'for', 'to', 'from', 'by', 'with', 'about',
]);

/**
 * Extract likely proper names (capitalized tokens not in common word list) from a message.
 * Returns unique lowercase names.
 */
export function extractCandidateNames(message: string): string[] {
  // Match capitalized words of length 2+
  const tokens = message.match(/\b[A-Z][a-z]{1,}\b/g) ?? [];
  const names = tokens
    .map(t => t.toLowerCase())
    .filter(t => !COMMON_WORDS.has(t));
  return [...new Set(names)];
}

export type NameAmbiguity = { name: string; tasks: Task[] };

/**
 * Detect if the message mentions a name that appears in multiple active tasks.
 * Returns the first ambiguous name + matching tasks, or null.
 */
export function detectNameAmbiguity(message: string, tasks: Task[]): NameAmbiguity | null {
  const names = extractCandidateNames(message);
  const active = tasks.filter(t => t.status !== 'completed' && !t.deletedAt);

  for (const name of names) {
    const matches = active.filter(t => {
      const normalized = normalizeTaskTitle(t.title).toLowerCase();
      return normalized.includes(name);
    });

    if (matches.length >= 2) {
      return { name, tasks: matches };
    }
  }

  return null;
}

/**
 * Format a name ambiguity into a user-friendly clarification message.
 */
export function formatNameAmbiguityMessage(ambiguity: NameAmbiguity, attemptedTitle: string): string {
  const taskList = ambiguity.tasks
    .slice(0, 3)
    .map(task => {
      const due = task.dueAt
        ? ` (${new Date(task.dueAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })})`
        : '';
      return `• ${task.title}${due}`;
    })
    .join('\n');

  const moreText = ambiguity.tasks.length > 3 ? `\n• ... and ${ambiguity.tasks.length - 3} more` : '';

  return `I found ${ambiguity.tasks.length} existing tasks with "${ambiguity.name}":\n${taskList}${moreText}\n\nDid you mean one of these, or should I create a new reminder for "${attemptedTitle}"?`;
}
