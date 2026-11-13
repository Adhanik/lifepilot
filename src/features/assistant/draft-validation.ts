export function combineReminderDateTime(date: Date | null, time: Date | null): Date | null {
  if (!date || !time || Number.isNaN(date.getTime()) || Number.isNaN(time.getTime())) return null;
  const result = new Date(date);
  result.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return result;
}

export function reminderDraftValidation(title: string, dueAt: Date | null, hasDate: boolean, hasTime: boolean, now = new Date(), draftError?: string): string | null {
  if (!title.trim()) return 'Enter a task title.';
  if (title.trim().length > 200) return 'Keep the task title to 200 characters or fewer.';
  if (!hasDate) return 'Choose a reminder date.';
  if (!hasTime) return 'Choose a reminder time.';
  if (!dueAt || Number.isNaN(dueAt.getTime())) return 'Choose a valid date and time.';
  if (dueAt.getTime() <= now.getTime()) return 'Choose a future date and time.';
  return draftError ?? null;
}

export function isReminderDraftValid(title: string, dueAt: Date | null, hasTime: boolean, now = new Date()): boolean {
  return reminderDraftValidation(title, dueAt, !!dueAt, hasTime, now) === null;
}
