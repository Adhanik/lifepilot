import type { AssistantResponse } from './assistant-schema';

export type PendingIntent = { kind: 'create_reminder'; title: string | null; dueAt: string | null; recurrence: 'once' | 'daily' | 'weekly' | 'monthly'; datePreference?: 'next_week' | 'next_weekend' | null; afterHour?: number | null; dayOffset?: 0 | 1 | null; timeProvenance?: 'provided' | 'suggested' | 'missing' };
export type IntentResolution = { intent: PendingIntent | null; response: AssistantResponse };

export function resolveReminderIntent(message: string, previous: PendingIntent | null, now = new Date()): IntentResolution | null {
  const text = message.trim();
  const independent = text.match(/^(?:have to|i have to|i need to)\s+(.+?)\s+(?:at\s+(\d{1,2})(?:(?::|\.)(\d{2}))?\s*(am|pm)\s+)?(today|tomorrow|tom|tmrw)(?:\s+at\s+(\d{1,2})(?:(?::|\.)(\d{2}))?\s*(am|pm))?\.?$/i);
  if (independent) {
    const timing = parseTiming(text, now);
    const title = independent[1].replace(/\s+at\s+\d{1,2}(?:(?::|\.)\d{2})?\s*(?:am|pm)\s*$/i, '').replace(/^(?:go\s+on|go\s+for)\s+/i, 'Go for a ');
    if (!timing) return { intent: { kind: 'create_reminder', title, dueAt: null, recurrence: 'once', dayOffset: independent[5].toLowerCase() === 'today' ? 0 : 1, timeProvenance: 'missing' }, response: { type: 'clarification', message: `What time ${independent[5].toLowerCase()} should I use for ${title}?` } };
    return { intent: null, response: proposal(title, timing, 'once') };
  }
  if (/^(?:please\s+)?remind(?:\s+me)?(?:\s+for)?\s*/i.test(text)) {
    const titleMatch = text.match(/^(?:please\s+)?remind(?:\s+me)?(?:\s+for|to)?\s*(.*?)(?:\s+(?:today|tomorrow|tom|tmrw|next weekend)\b|$)/i);
    let title = titleMatch?.[1]?.trim() || null;
    if (text.toLowerCase().includes('next weekend')) title = title?.replace(/\bnext weekend\b/ig, '').trim() || null;
    title = title?.replace(/\bnext week\b/ig, '').trim() || null;
    const timing = parseTiming(text, now);
    if (text.toLowerCase().includes('next weekend')) return { intent: { kind: 'create_reminder', title, dueAt: null, recurrence: 'once' }, response: { type: 'clarification', message: title ? 'Which exact date and time next weekend should I use?' : 'What is the reminder for, and which exact date and time next weekend should I use?' } };
    if (!title) return { intent: { kind: 'create_reminder', title: null, dueAt: timing?.toISOString() ?? null, recurrence: 'once' }, response: { type: 'clarification', message: 'What is the reminder for?' } };
    if (!timing && /next week/i.test(text)) return { intent: null, response: proposal(title, suggestedNextWeek(now), 'once', true) };
    if (!timing) return { intent: { kind: 'create_reminder', title, dueAt: null, recurrence: 'once', timeProvenance: 'missing' }, response: { type: 'clarification', message: 'When is this reminder due?' } };
    return { intent: null, response: proposal(title, timing, 'once') };
  }
  if (previous?.kind === 'create_reminder') {
    let timing = parseTiming(text, now);
    if (!timing && previous.dayOffset !== null && previous.dayOffset !== undefined) {
      const time = text.match(/(\d{1,2})(?:(?::|\.)(\d{2}))?\s*(am|pm)/i);
      if (time) {
        let hour = Number(time[1]);
        if (time[3].toLowerCase() === 'pm' && hour < 12) hour += 12;
        if (time[3].toLowerCase() === 'am' && hour === 12) hour = 0;
        timing = new Date(now);
        timing.setDate(timing.getDate() + previous.dayOffset);
        timing.setHours(hour, Number(time[2] ?? 0), 0, 0);
      }
    }
    const next: PendingIntent = { ...previous, dueAt: timing?.toISOString() ?? previous.dueAt };
    if (timing && previous.dayOffset !== null && previous.dayOffset !== undefined) {
      const requestedDay = new Date(now);
      requestedDay.setDate(requestedDay.getDate() + previous.dayOffset);
      timing.setFullYear(requestedDay.getFullYear(), requestedDay.getMonth(), requestedDay.getDate());
      next.dueAt = timing.toISOString();
    }
    if (!previous.title) { const cleaned = text.replace(/^for\s+/i, '').replace(/\b(today|tomorrow|tom|tmrw|any day in next week|next week|preferably.*|morning.*)\b.*$/i, '').replace(/[ ,]+$/, '').trim(); if (cleaned) next.title = cleaned; }
    if (!next.title) return { intent: next, response: { type: 'clarification', message: 'What is the reminder for?' } };
    if (!next.dueAt && /next week/i.test(text)) {
      next.datePreference = 'next_week';
      const afterHour = text.match(/after\s+(\d{1,2})/i)?.[1];
      next.afterHour = afterHour ? Number(afterHour) : 9;
    }
    if (next.datePreference === 'next_week' && next.title) {
      const suggestion = new Date(now);
      const daysUntilTuesday = (2 - suggestion.getDay() + 7) % 7 || 7;
      suggestion.setDate(suggestion.getDate() + daysUntilTuesday);
      suggestion.setHours(Math.max(9, next.afterHour ?? 9), 0, 0, 0);
      return { intent: null, response: proposal(next.title, suggestion, next.recurrence, true) };
    }
    if (!next.dueAt) return { intent: next, response: { type: 'clarification', message: `When should I remind you about ${next.title}?` } };
    return { intent: null, response: proposal(next.title, new Date(next.dueAt), next.recurrence) };
  }
  const intention = text.match(/^(?:i have to|i need to)\s+(.+?)\s+(?:at\s+(\d{1,2})(?::|\.)(\d{2})\s*(am|pm)\s+)?(today|tomorrow|tom|tmrw)(?:\s+at\s+(\d{1,2})(?::|\.)(\d{2})\s*(am|pm))?\.?$/i);
  if (intention) {
    const timing = parseTiming(text, now);
    if (timing) return { intent: null, response: proposal(intention[1], timing, 'once') };
  }
  return null;
}
export function parseTiming(text: string, now: Date): Date | null {
  const relative = text.match(/\b(today|tomorrow|tom|tmrw)\b/i)?.[1]?.toLowerCase();
  const time = text.match(/\b(?:at\s+)?(\d{1,2})(?:(?::|\.)(\d{2}))?\s*(am|pm)\b/i);
  if (!relative || !time) return null;
  let hour = Number(time[1]);
  const minutes = Number(time[2] ?? 0);
  if (hour > 12 || minutes > 59) return null;
  if (time[3].toLowerCase() === 'pm' && hour < 12) hour += 12;
  if (time[3].toLowerCase() === 'am' && hour === 12) hour = 0;
  const date = new Date(now);
  if (relative !== 'today') date.setDate(date.getDate() + 1);
  date.setHours(hour, minutes, 0, 0);
  return date;
}

function suggestedNextWeek(now: Date): Date {
  const date = new Date(now);
  date.setDate(date.getDate() + ((2 - date.getDay() + 7) % 7 || 7));
  date.setHours(9, 0, 0, 0);
  return date;
}
function proposal(title: string, date: Date, recurrence: PendingIntent['recurrence'], suggested = false): AssistantResponse {
  return { type: 'proposal', message: `Task: ${title}\n${suggested ? 'Suggested time' : 'Due'}: ${date.toLocaleString()}\nReminder: At due time\nRepeat: ${recurrence === 'once' ? 'One time' : recurrence}`, action: { type: 'create_task', task: { title, description: null, category: null, priority: 'none', status: 'active', dueAt: date.toISOString(), dueHasTime: true }, reminder: { offset: 'due', customAt: null, recurrence, weekdays: [] } } };
}
