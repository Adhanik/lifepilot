export type OccurrenceStatus = 'pending' | 'completed';
export type ReminderOccurrence = {
  reminderId: string;
  key: string;
  scheduledAt: string;
  status: OccurrenceStatus;
  completedAt: string | null;
  snoozedUntil: string | null;
};

export function occurrenceKey(scheduledAt: string): string {
  const date = new Date(scheduledAt);
  if (Number.isNaN(date.getTime())) throw new Error('An occurrence needs a valid scheduled time.');
  return date.toISOString();
}

/** Completion is scoped to one occurrence and is idempotent. */
export function completeOccurrence(occurrence: ReminderOccurrence, completedAt: string): ReminderOccurrence {
  if (occurrence.status === 'completed') return occurrence;
  return { ...occurrence, status: 'completed', completedAt, snoozedUntil: null };
}

export function snoozeOccurrence(occurrence: ReminderOccurrence, until: string): ReminderOccurrence {
  if (occurrence.status === 'completed') return occurrence;
  return { ...occurrence, snoozedUntil: occurrenceKey(until) };
}

/** Still pending never resets completion, recurrence, or automatic follow-up counts. */
export function keepOccurrencePending(occurrence: ReminderOccurrence): ReminderOccurrence {
  return occurrence;
}
