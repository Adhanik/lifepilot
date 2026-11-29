import type { AssistantResponse } from './assistant-schema';
import type { TaskInput } from '@/features/tasks/task-model';
import type { ReminderInput } from '@/features/reminders/reminder-model';
export type TaskDraft = { title: string | null; dueAt: string | null; dayPreference: 'today' | 'tomorrow' | 'next_week' | 'next_weekend' | 'weekday' | null; weekday: number | null; time: { kind: 'exact' | 'morning' | 'missing'; hour?: number; minute?: number }; reminderRequested: boolean; recurrence: 'once' | 'daily' | 'weekly' | 'monthly' | 'weekdays'; weekdays?: number[]; reminderCustomAt?: string | null; provenance: 'provided' | 'suggested' | 'missing'; informational?: boolean; error?: string };
const weekdays: Record<string, number> = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };

export function resolveTaskDraft(message: string, previous: TaskDraft | null, now = new Date()): { draft: TaskDraft | null; response: AssistantResponse } | null {
  const text = message.trim();
  const newIntention = /(?:remind(?:\s+me)?|(?:i\s+)?(?:have to|need to)\b|\bevery\b)/i.test(text);
  const separateReminder = [...text.matchAll(/remind\s+me\s+(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)/ig)].at(-1);
  const base: TaskDraft = newIntention || !previous ? emptyDraft() : { ...previous, error: undefined };
  const recurrence = /every\s+weekend/i.test(text) ? { kind: 'weekdays' as const, days: [0, 6] } : /every\s+(?:weekday|weekdays)/i.test(text) ? { kind: 'weekdays' as const, days: [1, 2, 3, 4, 5] } : null;
  const relative = text.match(/\bin\s+(\d+)\s+(minute|minutes|min|mins|hour|hours|day|days|week|weeks|month|months)\b/i);
  if (relative) {
    const amount = Number(relative[1]);
    const unit = relative[2].toLowerCase();
    let date: Date;
    if (unit.startsWith('minute') || unit.startsWith('min')) {
      date = new Date(now.getTime() + amount * 60000);
      base.time = { kind: 'exact', hour: date.getHours(), minute: date.getMinutes() };
      base.provenance = 'provided';
    } else if (unit.startsWith('hour')) {
      date = new Date(now.getTime() + amount * 3600000);
      base.time = { kind: 'exact', hour: date.getHours(), minute: date.getMinutes() };
      base.provenance = 'provided';
    } else if (unit.startsWith('day')) {
      date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + amount);
      base.time = { kind: 'missing' };
      base.provenance = 'suggested';
    } else if (unit.startsWith('week')) {
      date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + amount * 7);
      base.time = { kind: 'missing' };
      base.provenance = 'suggested';
    } else {
      // months
      date = new Date(now.getFullYear(), now.getMonth() + amount, now.getDate());
      base.time = { kind: 'missing' };
      base.provenance = 'suggested';
    }
    base.dueAt = date.toISOString(); base.dayPreference = null; base.weekday = null;
  }
  const calendar = parseCalendarDate(text, now);
  const namedDays = [...text.matchAll(/\b(?:day after tomorrow|tomorrow|today|tonight|tmrw|tom)\b/ig)];
  if (!separateReminder && namedDays.length + Number(!!relative) + Number(!!calendar) > 1) {
    base.error = 'More than one date was specified. Choose one destination date and time.';
  }
  if (calendar) {
    if (calendar.error) base.error = calendar.error;
    else { base.dueAt = calendar.date!.toISOString(); base.dayPreference = null; base.weekday = null; }
  }
  if (/every\s+(?:two|2|second|other)\s+weeks?|fortnight/i.test(text)) base.error = 'Every two weeks is not supported yet. Choose every week, every month, or a one-time reminder.';
  if (/\bevery\s+(?:other\s+day|2\s+days|two\s+days)\b/i.test(text)) base.error = 'Every other day is not supported yet. Choose daily, every week, or a one-time reminder.';
  if (/\bbiweekly\b/i.test(text)) base.error = '"Biweekly" is ambiguous (twice a week or every two weeks). Choose weekly or every two weeks, then pick one-time or weekly.';
  if (/\bevery\s+[3-9]\s+(?:days?|weeks?|months?)\b/i.test(text)) base.error = 'Custom intervals (every 3 or more days/weeks/months) are not supported yet. Choose daily, weekly, monthly, or a one-time reminder.';
  const monthlyDay = text.match(/every\s+month\s+(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?/i);
  if (monthlyDay) {
    const day = Number(monthlyDay[1]);
    if (day < 1 || day > 31) base.error = 'Choose a valid day of the month.';
    else { const date = new Date(now.getFullYear(), now.getMonth(), day, now.getHours(), now.getMinutes()); if (date <= now) date.setMonth(date.getMonth() + 1); base.dueAt = date.toISOString(); base.recurrence = 'monthly'; }
  }
  if (separateReminder) {
    const reminderTime = parseExactTime(separateReminder[0]);
    if (reminderTime?.kind === 'exact') {
      const date = new Date(now);
      if (separateReminder[1].toLowerCase() === 'tomorrow') date.setDate(date.getDate() + 1);
      else if (separateReminder[1].toLowerCase() !== 'today') date.setDate(date.getDate() + ((weekdays[separateReminder[1].toLowerCase()] - date.getDay() + 7) % 7 || 7));
      date.setHours(reminderTime.hour ?? 0, reminderTime.minute ?? 0, 0, 0);
      base.reminderCustomAt = date.toISOString();
      base.dueAt = null;
    }
  }
  if (recurrence) { base.recurrence = recurrence.kind; base.weekdays = recurrence.days; }
  else if (newIntention) base.recurrence = /every\s+(?:day|morning)|\bdaily\b/i.test(text) ? 'daily' : /every\s+(?:week|mon|monday|tue|tuesday|wed|wednesday|thu|thursday|fri|friday|sat|saturday|sun|sunday)|\bweekly\b/i.test(text) ? 'weekly' : /every\s+month/i.test(text) ? 'monthly' : 'once';
  if (newIntention) {
    const candidateTitle = extractTitle(separateReminder ? text.replace(separateReminder[0], '') : text);
    const continuation = previous?.title && /^(?:i\s+)?(?:need to|have to)\s+(?:renew|update|change|finish)\b/i.test(text);
    base.title = continuation ? previous.title : candidateTitle;
    base.reminderRequested = /remind(?:\s+me)?/i.test(text) || (!/\b(no reminder|without reminder)\b/i.test(text) && (base.dayPreference !== null || base.time.kind !== 'missing' || !/^(?:i\s+)?(?:need to|have to)\b/i.test(text)));
    if (continuation) base.reminderRequested = previous!.reminderRequested;
    if (recurrence) { base.recurrence = recurrence.kind; base.weekdays = recurrence.days; }
    base.informational = /^(?:save|note|idea)\b/i.test(text);
    if (newIntention && previous?.dayPreference && !/\b(tomorrow|today|tonight|next week|next weekend)\b/i.test(text)) base.dayPreference = previous.dayPreference;
    if (newIntention && previous?.title && /^(?:i\s+)?(?:need to|have to)\s+(?:renew|update|change|finish)\b/i.test(text)) base.time = previous.time;
    if (base.informational) base.reminderRequested = false;
  } else if (!previous) return null;
  if (/^cancel\b/i.test(text)) return { draft: null, response: { type: 'answer', message: 'Draft cancelled. No task was created.' } };
  if (newIntention || previous) {
    if (/tonight/i.test(text)) base.dayPreference = 'today';
    else if (/next weekend/i.test(text)) base.dayPreference = 'next_weekend';
    else if (/next week/i.test(text)) base.dayPreference = 'next_week';
    else if (/\bday after tomorrow\b/i.test(text)) { base.dueAt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2).toISOString(); base.dayPreference = null; }
    else if (/\b(?:tomorrow|tom|tmrw)\b/i.test(text)) base.dayPreference = 'tomorrow';
    else if (/today/i.test(text)) base.dayPreference = 'today';
    if (calendar?.date || relative) { base.dayPreference = null; base.weekday = null; }
    if (base.recurrence !== 'once' && !base.dayPreference) base.dayPreference = base.dueAt ? null : 'today';
  }
  const recurringWeekday = Object.entries(weekdays).find(([name]) => new RegExp(`\\bevery\\s+${name}\\b`, 'i').test(text));
  if (recurringWeekday) { base.dayPreference = 'weekday'; base.weekday = recurringWeekday[1]; }
  const weekday = Object.entries(weekdays).find(([name]) => new RegExp(`\\b(?:by\\s+|on\\s+|coming\\s+)${name}\\b`, 'i').test(text));
  if (weekday) { base.dayPreference = 'weekday'; base.weekday = weekday[1]; }
  const timing = parseExactTime(text) ?? (relative ? base.time : null);
  if (timing) { base.time = timing; base.provenance = 'provided'; }
  else if (/morning/i.test(text) && base.time.kind === 'missing') base.time = { kind: 'morning' };
  if (base.error) return { draft: base, response: { type: 'clarification', message: base.error } };
  const invalidTime = text.match(/\bat\s+(\d{1,2})(?:(?::|\.)(\d{2}))?\s*(am|pm)?\b/i);
  if (invalidTime && (Number(invalidTime[1]) > (invalidTime[3] ? 12 : 23) || Number(invalidTime[2] ?? 0) > 59)) return { draft: base, response: { type: 'clarification', message: 'Choose a valid time.' } };
  if (!base.title) return { draft: base, response: { type: 'clarification', message: 'What is the task?' } };
  if (!base.dayPreference && !base.dueAt) {
    if (relative) return { draft: null, response: proposal(base, now) };
    if (base.reminderRequested && base.time.kind === 'missing') return { draft: base, response: { type: 'clarification', message: `When should I remind you about ${base.title}?` } };
    if (base.time.kind === 'exact') {
      // Time-only requests mean today if that time is still ahead; past times require a date in the draft card.
      const candidate = new Date(now);
      candidate.setHours(base.time.hour ?? 0, base.time.minute ?? 0, 0, 0);
      if (candidate <= now && base.recurrence === 'once') return { draft: base, response: { type: 'clarification', message: `${base.title} at ${base.time.hour}:${String(base.time.minute ?? 0).padStart(2, '0')} has already passed today. Did you mean tomorrow?` } };
      base.dayPreference = 'today';
    } else {
      if (base.reminderRequested) return { draft: base, response: { type: 'clarification', message: `When should I remind you about ${base.title}?` } };
      return { draft: null, response: proposal({ ...base, reminderRequested: false }, now) };
    }
  }
  if (base.dayPreference === 'next_week' && base.weekday === null && newIntention && !/next week/i.test(text)) return { draft: base, response: { type: 'clarification', message: 'Which day next week should I use?' } };
  if (base.dayPreference === 'next_week' && base.weekday === null && base.time.kind === 'exact' && newIntention && /next week/i.test(text)) return { draft: base, response: { type: 'clarification', message: 'Which day next week should I use?' } };
  if ((base.dayPreference === 'weekday' && base.weekday === null) || (base.dayPreference === 'next_week' && base.weekday === null)) return { draft: base, response: { type: 'clarification', message: 'Which day next week should I use?' } };
  if (base.dayPreference === 'next_weekend') return { draft: base, response: { type: 'clarification', message: 'Choose Saturday or Sunday and an exact time.' } };
  if (base.time.kind === 'missing' || base.time.kind === 'morning' || (base.dayPreference === 'next_week' && base.time.kind !== 'exact')) return { draft: base, response: { type: 'clarification', message: `Choose an exact date and time for ${base.title}.` } };
  return { draft: null, response: proposal(base, now) };
}

export function proposal(draft: TaskDraft, now: Date): AssistantResponse {
  const date = draft.dueAt ? new Date(draft.dueAt) : draft.dayPreference ? resolveDate(draft, now) : null;
  if (date && draft.time.kind === 'exact') date.setHours(draft.time.hour ?? 0, draft.time.minute ?? 0, 0, 0);
  if (draft.time.kind !== 'exact' && (date || draft.reminderRequested)) return { type: 'clarification', message: `Choose an exact date and time for ${draft.title}.` };
  if (draft.error) return { type: 'clarification', message: draft.error };
  if (date && date <= now && draft.recurrence === 'once') return { type: 'clarification', message: 'Choose a future date and time.' };
  const task: TaskInput = { title: draft.title!, description: null, category: null, priority: 'none', status: 'active', dueAt: date?.toISOString() ?? null, dueHasTime: !!date };
  const customReminder = draft.reminderCustomAt ? { offset: 'custom' as const, customAt: draft.reminderCustomAt, recurrence: draft.recurrence, weekdays: draft.weekdays ?? [] } : null;
  const reminder: ReminderInput | null = customReminder ?? (draft.reminderRequested || (date && date > now && !draft.informational) ? { offset: 'due', customAt: null, recurrence: draft.recurrence, weekdays: draft.weekdays ?? [] } : null);
  return { type: 'proposal', message: `Task: ${draft.title}\n${date ? `${draft.provenance === 'provided' && draft.time.kind === 'exact' ? 'Due' : 'Suggested time'}: ${date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} at ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : 'Due: No due date'}\nReminder: ${reminder ? 'At due time' : 'No reminder'}\nRepeat: ${draft.recurrence === 'once' ? 'One time' : draft.recurrence}`, action: { type: 'create_task', task, reminder } };
}
export function draftFromTask(title: string, dueAt: string | null, recurrence: TaskDraft['recurrence'] = 'once', weekdays: number[] = [], reminderCustomAt: string | null = null): TaskDraft {
  const date = dueAt ? new Date(dueAt) : null;
  return { title, dueAt, dayPreference: null, weekday: null, time: date ? { kind: 'exact', hour: date.getHours(), minute: date.getMinutes() } : { kind: 'missing' }, reminderRequested: true, recurrence, weekdays, reminderCustomAt, provenance: date ? 'provided' : 'missing' };
}
export function draftDate(draft: TaskDraft, now = new Date()): Date | null { return draft.dueAt ? new Date(draft.dueAt) : draft.dayPreference ? resolveDate(draft, now) : null; }
function resolveDate(draft: TaskDraft, now: Date): Date {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (draft.dayPreference === 'tomorrow') date.setDate(date.getDate() + 1);
  if (draft.dayPreference === 'next_week') date.setDate(date.getDate() + ((8 - date.getDay()) % 7 || 7) + (draft.weekday === null ? 1 : (draft.weekday - 1 + 7) % 7));
  if (draft.dayPreference === 'next_weekend') date.setDate(date.getDate() + ((6 - date.getDay() + 7) % 7) + 7);
  if (draft.dayPreference === 'weekday') { const target = draft.weekday ?? 0; date.setDate(date.getDate() + ((target - date.getDay() + 7) % 7 || 7)); }
  return date;
}
function parseExactTime(text: string): TaskDraft['time'] | null {
  const namedTime = text.match(/\b(?:at\s+)?(noon|midday|midnight)\b/i);
  if (namedTime) return { kind: 'exact', hour: namedTime[1].toLowerCase() === 'midnight' ? 0 : 12, minute: 0 };
  const match = text.match(/\b(?:at\s+)?(\d{1,2})(?:(?::|\.)(\d{2}))?\s*(am|pm)\b/i);
  if (match) {
    let hour = Number(match[1]);
    if (match[3].toLowerCase() === 'pm' && hour < 12) hour += 12;
    if (match[3].toLowerCase() === 'am' && hour === 12) hour = 0;
    return { kind: 'exact', hour, minute: Number(match[2] ?? 0) };
  }
  const contextual = text.match(/\b(?:at\s+)?(\d{1,2})(?:(?::|\.)(\d{2}))?\s*(?:in\s+(?:the\s+)?(morning|afternoon|evening)|tonight)\b/i) ?? (/tonight/i.test(text) ? text.match(/\bat\s+(\d{1,2})(?:(?::|\.)(\d{2}))?\b/i) : null);
  if (contextual) {
    let hour = Number(contextual[1]);
    if (contextual[3] !== 'morning' && hour < 12) hour += 12;
    return { kind: 'exact', hour, minute: Number(contextual[2] ?? 0) };
  }
  const bareHour = text.match(/\b(?:at\s+)?(\d{1,2})\b/i);
  if (bareHour && /\b(tomorrow|today|tonight)\b/i.test(text)) {
    let hour = Number(bareHour[1]);
    if (/\bpm\b|afternoon|evening|tonight/i.test(text) && hour < 12) hour += 12;
    return { kind: 'exact', hour, minute: 0 };
  }
  return null;
}
function emptyDraft(): TaskDraft { return { title: null, dueAt: null, dayPreference: null, weekday: null, time: { kind: 'missing' }, reminderRequested: true, recurrence: 'once', provenance: 'missing' }; }
function extractTitle(text: string): string | null {
  const calendar = parseCalendarDate(text, new Date());
  if (calendar) text = text.replace(calendar.match, '');
  let title = text.replace(/[.?!]+$/, '').replace(/^.*?remind(?:\s+me)?(?:\s+(?:for|to|about))?\s*/i, '').replace(/,?\s*remind me(?:\s+(?:morning|afternoon|evening))?$/i, '').replace(/^(?:i\s+)?(?:have to|need to)\s+/i, '');
  title = title.replace(/^(?:go\s+(?:on|for)\s+)/i, 'Go for a ').replace(/\b(?:every\s+)?(?:day after tomorrow|today|tomorrow|tom|tmrw|next week|next weekend|coming\s+(?:mon|tue|wed|thu|fri|sat|sun)(?:day)?|morning|tonight)\b/ig, '').replace(/\b(?:every\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/ig, '').replace(/\bin\s+(?:the\s+)?(?:afternoon|evening)\b/ig, '');
  title = title.replace(/\bat\s+(?:\d{1,2}(?:(?::|\.)\d{2})?\s*(?:am|pm)?|noon|midday|midnight)/ig, '').replace(/\bevery\s+(?:day|morning|weekday|weekdays?|weekend|two\s+weeks|2\s+weeks|month(?:\s+(?:on\s+)?(?:the\s+)?\d{1,2}(?:st|nd|rd|th)?)?|mon|monday|tue|tuesday|wed|wednesday|thu|thursday|fri|friday|sat|saturday|sun|sunday)\b/ig, '').replace(/\b(?:daily|weekly)\b/ig, '').replace(/\bin\s+\d+\s+(?:minutes?|mins?|hours?|days?|weeks?|months?)\b/ig, '').replace(/,?\s*remind me\s+(?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)/ig, '').replace(/\s+by\s*$/i, '').replace(/\s{2,}/g, ' ').replace(/^[ ,]+|[ ,]+$/g, '').replace(/\s+by\s*$/i, '');
  return title ? title.replace(/^to\s+/i, '').replace(/^./, (letter) => letter.toUpperCase()) : null;
}


// Parse explicit dates as local calendar components; never Date.parse ambiguous numeric dates.
function parseCalendarDate(text: string, now: Date): { date?: Date; error?: string; match: string } | null {
  const months = ['january','february','march','april','may','june','july','august','september','october','november','december'];
  const iso = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const named = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(January|February|March|April|May|June|July|August|September|October|November|December)(?:\s+(\d{4}))?\b/i);
  if (!iso && !named) {
    const ambiguous = text.match(/\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b/);
    return ambiguous ? { match: ambiguous[0], error: 'Use an unambiguous date such as 1 December 2026 or 2026-12-01.' } : null;
  }
  const year = iso ? Number(iso[1]) : Number(named![3] ?? now.getFullYear());
  const month = iso ? Number(iso[2]) - 1 : months.indexOf(named![2].toLowerCase());
  const day = Number(iso ? iso[3] : named![1]);
  const date = new Date(year, month, day);
  const match = (iso ?? named)![0];
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return { match, error: 'Choose a valid calendar date.' };
  return { match, date };
}
