import type { AssistantResponse } from './assistant-schema';

export type PendingIntent = { kind: 'create_reminder'; title: string | null; dueAt: string | null; recurrence: 'once' | 'daily' | 'weekly' | 'monthly' };
export type IntentResolution = { intent: PendingIntent | null; response: AssistantResponse };

export function resolveReminderIntent(message: string, previous: PendingIntent | null, now = new Date()): IntentResolution | null {
  const text = message.trim();
  if (/^(?:please\s+)?remind me(?:\s+for)?\s*/i.test(text)) {
    const titleMatch = text.match(/^(?:please\s+)?remind me(?:\s+for|to)?\s*(.*?)(?:\s+(?:today|tomorrow|tom|tmrw|next weekend)\b|$)/i);
    let title = titleMatch?.[1]?.trim() || null;
    if (text.toLowerCase().includes('next weekend')) title = title?.replace(/\bnext weekend\b/ig, '').trim() || null;
    const timing = parseTiming(text, now);
    if (text.toLowerCase().includes('next weekend')) return { intent: { kind: 'create_reminder', title, dueAt: null, recurrence: 'once' }, response: { type: 'clarification', message: title ? 'Which exact date and time next weekend should I use?' : 'What is the reminder for, and which exact date and time next weekend should I use?' } };
    if (!title) return { intent: { kind: 'create_reminder', title: null, dueAt: timing?.toISOString() ?? null, recurrence: 'once' }, response: { type: 'clarification', message: 'What is the reminder for?' } };
    if (!timing) return { intent: { kind: 'create_reminder', title, dueAt: null, recurrence: 'once' }, response: { type: 'clarification', message: 'When is this reminder due?' } };
    return { intent: null, response: proposal(title, timing, 'once') };
  }
  if (previous?.kind === 'create_reminder') {
    const timing = parseTiming(text, now);
    const next: PendingIntent = { ...previous, dueAt: timing?.toISOString() ?? previous.dueAt };
    if (!previous.title) { const cleaned = text.replace(/\b(today|tomorrow|tom|tmrw)\b.*$/i, '').trim(); if (cleaned) next.title = cleaned; }
    if (!next.title) return { intent: next, response: { type: 'clarification', message: 'What is the reminder for?' } };
    if (!next.dueAt) return { intent: next, response: { type: 'clarification', message: `When should I remind you about ${next.title}?` } };
    return { intent: null, response: proposal(next.title, new Date(next.dueAt), next.recurrence) };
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

function proposal(title: string, date: Date, recurrence: PendingIntent['recurrence']): AssistantResponse {
  return { type: 'proposal', message: `Task: ${title}\nDue: ${date.toLocaleString()}\nReminder: At due time\nRepeat: ${recurrence === 'once' ? 'One time' : recurrence}`, action: { type: 'create_task', task: { title, description: null, category: null, priority: 'none', status: 'active', dueAt: date.toISOString(), dueHasTime: true }, reminder: { offset: 'due', customAt: null, recurrence, weekdays: [] } } };
}
