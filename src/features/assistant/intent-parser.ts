import { DayPreference, IntentTime, StructuredIntent } from './intent-model';

export function parseStructuredIntention(message: string, now: Date): StructuredIntent | null {
  const text = message.trim();
  const reminderRequested = /remind(?:\s+me)?/i.test(text);
  const firstPerson = /^(?:i\s+)?(?:have to|need to)\b/i.test(text);
  if (!reminderRequested && !firstPerson) return null;
  const day = dayPreference(text);
  const time = parseIntentTime(text);
  const title = extractTitle(text, reminderRequested);
  if (!title) return null;
  const recurrence = /every\s+(day|morning)/i.test(text) ? 'daily' : /every\s+week/i.test(text) ? 'weekly' : /every\s+month/i.test(text) ? 'monthly' : 'once';
  return { title, reminderRequested, day, time, recurrence };
}

function dayPreference(text: string): DayPreference | null {
  if (/next weekend/i.test(text)) return 'next_weekend';
  if (/next week/i.test(text)) return 'next_week';
  if (/tomorrow|tom|tmrw/i.test(text)) return 'tomorrow';
  if (/today/i.test(text)) return 'today';
  return null;
}

function parseIntentTime(text: string): IntentTime {
  const exact = text.match(/\b(?:at\s+)?(\d{1,2})(?:(?::|\.)(\d{2}))?\s*(am|pm)\b/i) ?? text.match(/\bat\s+(\d{1,2})(?:(?::|\.)(\d{2}))?\s+in\s+(the\s+)?morning\b/i);
  if (exact) {
    let hour = Number(exact[1]);
    const marker = exact[3]?.toLowerCase() ?? 'am';
    if (marker === 'pm' && hour < 12) hour += 12;
    if (marker === 'am' && hour === 12) hour = 0;
    if (hour <= 23 && Number(exact[2] ?? 0) <= 59) return { kind: 'exact', hour, minute: Number(exact[2] ?? 0), provenance: 'provided' };
  }
  if (/morning/i.test(text)) return { kind: 'morning', provenance: 'missing' };
  return { kind: 'missing', provenance: 'missing' };
}

function extractTitle(text: string, reminderRequested: boolean): string | null {
  let title = text.trim().replace(/[.?!]+$/, '');
  if (reminderRequested) title = title.includes('remind me') && !/^(?:please\s+)?remind/i.test(title) ? title.replace(/,?\s*remind me$/i, '') : title.replace(/^.*?remind(?:\s+me)?(?:\s+for|\s+to)?\s*/i, '');
  else title = title.replace(/^(?:i\s+)?(?:have to|need to)\s+/i, '');
  title = title.replace(/^(?:go\s+(?:on|for)\s+)/i, 'Go for a ');
  title = title.replace(/\b(?:today|tomorrow|tom|tmrw|next week|next weekend)\b/ig, '');
  title = title.replace(/\bat\s+\d{1,2}(?:(?::|\.)\d{2})?\s*(?:am|pm)?\s*(?:in\s+(?:the\s+)?morning)?/ig, '');
  title = title.replace(/\b(?:in\s+the\s+)?morning\b/ig, '');
  title = title.replace(/\bevery\s+(?:day|morning|week|month)\b/ig, '');
  title = title.replace(/\s{2,}/g, ' ').replace(/^[ ,]+|[ ,]+$/g, '').trim();
  if (!title) return null;
  return title.charAt(0).toUpperCase() + title.slice(1);
}
