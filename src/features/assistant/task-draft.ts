import type { AssistantResponse } from './assistant-schema';
import type { TaskInput } from '@/features/tasks/task-model';
import type { ReminderInput } from '@/features/reminders/reminder-model';
export type TaskDraft = { title: string | null; dueAt: string | null; dayPreference: 'today' | 'tomorrow' | 'next_week' | 'next_weekend' | 'weekday' | null; weekday: number | null; time: { kind: 'exact' | 'morning' | 'missing'; hour?: number; minute?: number }; reminderRequested: boolean; recurrence: 'once' | 'daily' | 'weekly' | 'monthly'; provenance: 'provided' | 'suggested' | 'missing'; informational?: boolean };
const weekdays: Record<string, number> = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };

export function resolveTaskDraft(message: string, previous: TaskDraft | null, now = new Date()): { draft: TaskDraft | null; response: AssistantResponse } | null {
  const text = message.trim();
  const newIntention = /(?:remind(?:\s+me)?|(?:i\s+)?(?:have to|need to)\b)/i.test(text);
  const base: TaskDraft = newIntention || !previous ? emptyDraft() : { ...previous };
  if (newIntention) {
    const candidateTitle = extractTitle(text);
    const continuation = previous?.title && /^(?:i\s+)?(?:need to|have to)\s+(?:renew|update|change|finish)\b/i.test(text);
    base.title = continuation ? previous.title : candidateTitle;
    base.reminderRequested = /remind(?:\s+me)?/i.test(text) || (!/\b(no reminder|without reminder)\b/i.test(text) && (base.dayPreference !== null || base.time.kind !== 'missing' || !/^(?:i\s+)?(?:need to|have to)\b/i.test(text)));
    if (continuation) base.reminderRequested = previous!.reminderRequested;
    base.informational = /^(?:save|note|idea)\b/i.test(text);
    if (newIntention && previous?.dayPreference && !/\b(tomorrow|today|tonight|next week|next weekend)\b/i.test(text)) base.dayPreference = previous.dayPreference;
    if (newIntention && previous?.title && /^(?:i\s+)?(?:need to|have to)\s+(?:renew|update|change|finish)\b/i.test(text)) base.time = previous.time;
    if (base.informational) base.reminderRequested = false;
    base.recurrence = /every\s+(?:day|morning|weekday)|\bdaily\b/i.test(text) ? 'daily' : /every\s+(?:week|mon|monday|tue|tuesday|wed|wednesday|thu|thursday|fri|friday|sat|saturday|sun|sunday)|\bweekly\b/i.test(text) ? 'weekly' : /every\s+month/i.test(text) ? 'monthly' : 'once';
  } else if (!previous) return null;
  if (/^cancel\b/i.test(text)) return { draft: null, response: { type: 'answer', message: 'Draft cancelled. No task was created.' } };
  if (newIntention || previous) {
    if (/tonight/i.test(text)) base.dayPreference = 'today';
    else if (/next weekend/i.test(text)) base.dayPreference = 'next_weekend';
    else if (/next week/i.test(text)) base.dayPreference = 'next_week';
    else if (/tomorrow|tom|tmrw/i.test(text)) base.dayPreference = 'tomorrow';
    else if (/today/i.test(text)) base.dayPreference = 'today';
  }
  const weekday = Object.entries(weekdays).find(([name]) => new RegExp(`\\b(?:coming\\s+)?${name}\\b`, 'i').test(text));
  if (weekday) { base.dayPreference = 'weekday'; base.weekday = weekday[1]; }
  const timing = parseExactTime(text);
  if (timing) { base.time = timing; base.provenance = 'provided'; }
  else if (/morning/i.test(text) && base.time.kind === 'missing') base.time = { kind: 'morning' };
  if (!base.title) return { draft: base, response: { type: 'clarification', message: 'What is the task?' } };
  if (!base.dayPreference && !base.dueAt) {
    if (base.reminderRequested && base.time.kind === 'missing') return { draft: base, response: { type: 'clarification', message: `When should I remind you about ${base.title}?` } };
    if (base.time.kind === 'exact') {
      const candidate = new Date(now);
      candidate.setHours(base.time.hour ?? 0, base.time.minute ?? 0, 0, 0);
      if (candidate <= now) return { draft: base, response: { type: 'clarification', message: `${base.title} at ${base.time.hour}:${String(base.time.minute ?? 0).padStart(2, '0')} has already passed today. Did you mean tomorrow?` } };
      base.dayPreference = 'today';
    } else {
      if (base.reminderRequested) return { draft: base, response: { type: 'clarification', message: `When should I remind you about ${base.title}?` } };
      return { draft: null, response: proposal(base, now) };
    }
  }
  if (base.dayPreference === 'next_week' && base.weekday === null && newIntention && !/next week/i.test(text)) return { draft: base, response: { type: 'clarification', message: 'Which day next week should I use?' } };
  if (base.dayPreference === 'next_week' && base.weekday === null && base.time.kind === 'exact' && newIntention && /next week/i.test(text)) return { draft: base, response: { type: 'clarification', message: 'Which day next week should I use?' } };
  if ((base.dayPreference === 'weekday' && base.weekday === null) || (base.dayPreference === 'next_week' && base.weekday === null)) return { draft: base, response: { type: 'clarification', message: 'Which day next week should I use?' } };
  if (base.time.kind === 'missing' && base.dayPreference !== 'next_week' && base.dayPreference !== 'next_weekend') return { draft: base, response: { type: 'clarification', message: `What time should I use for ${base.title}?` } };
  return { draft: null, response: proposal(base, now) };
}

export function proposal(draft: TaskDraft, now: Date): AssistantResponse {
  const date = draft.dueAt ? new Date(draft.dueAt) : draft.dayPreference ? resolveDate(draft, now) : null;
  if (date && draft.time.kind === 'exact') date.setHours(draft.time.hour ?? 0, draft.time.minute ?? 0, 0, 0);
  if (date && draft.time.kind !== 'exact') date.setHours(9, 0, 0, 0);
  const task: TaskInput = { title: draft.title!, description: null, category: null, priority: 'none', status: 'active', dueAt: date?.toISOString() ?? null, dueHasTime: !!date };
  const reminder: ReminderInput | null = draft.reminderRequested || (date && date > now && !draft.informational) ? { offset: 'due', customAt: null, recurrence: draft.recurrence, weekdays: [] } : null;
  return { type: 'proposal', message: `Task: ${draft.title}\n${date ? `${draft.provenance === 'provided' && draft.time.kind === 'exact' ? 'Due' : 'Suggested time'}: ${date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} at ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : 'Due: No due date'}\nReminder: ${reminder ? 'At due time' : 'No reminder'}\nRepeat: ${draft.recurrence === 'once' ? 'One time' : draft.recurrence}`, action: { type: 'create_task', task, reminder } };
}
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
function emptyDraft(): TaskDraft { return { title: null, dueAt: null, dayPreference: null, weekday: null, time: { kind: 'missing' }, reminderRequested: false, recurrence: 'once', provenance: 'missing' }; }
function extractTitle(text: string): string | null {
  let title = text.replace(/[.?!]+$/, '').replace(/^.*?remind(?:\s+me)?(?:\s+(?:for|to|about))?\s*/i, '').replace(/,?\s*remind me(?:\s+(?:morning|afternoon|evening))?$/i, '').replace(/^(?:i\s+)?(?:have to|need to)\s+/i, '');
  title = title.replace(/^(?:go\s+(?:on|for)\s+)/i, 'Go for a ').replace(/\b(today|tomorrow|tom|tmrw|next week|next weekend|coming\s+(?:mon|tue|wed|thu|fri|sat|sun)(?:day)?|morning|tonight)\b/ig, '').replace(/\bin\s+(?:the\s+)?(?:afternoon|evening)\b/ig, '');
  title = title.replace(/\bat\s+(?:\d{1,2}(?:(?::|\.)\d{2})?\s*(?:am|pm)?|noon|midday|midnight)/ig, '').replace(/\bevery\s+(?:day|morning|weekday|week|month|mon|monday|tue|tuesday|wed|wednesday|thu|thursday|fri|friday|sat|saturday|sun|sunday)\b/ig, '').replace(/\b(?:daily|weekly)\b/ig, '').replace(/\s{2,}/g, ' ').replace(/^[ ,]+|[ ,]+$/g, '');
  return title ? title.charAt(0).toUpperCase() + title.slice(1) : null;
}

