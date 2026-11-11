import type { AssistantResponse } from './assistant-schema';

export function localTaskProposal(message: string, now = new Date()): AssistantResponse | null {
  const text = message.trim();
  if (/next weekend|sometime|later/i.test(text)) return { type: 'clarification', message: 'Which exact date and time should I use?' };
  const match = text.match(/^(?:please\s+)?remind me to\s+(.+?)\s+(today|tomorrow)\s+at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?:\s+(every\s+(?:day|morning|week|month|sunday|monday|tuesday|wednesday|thursday|friday|saturday)))?\.?$/i);
  if (!match) return null;
  const [, rawTitle, relativeDay, hourText, minuteText, meridiem, recurrenceText] = match;
  let hour = Number(hourText);
  if (meridiem?.toLowerCase() === 'pm' && hour < 12) hour += 12;
  if (meridiem?.toLowerCase() === 'am' && hour === 12) hour = 0;
  const date = new Date(now);
  if (relativeDay.toLowerCase() === 'tomorrow') date.setDate(date.getDate() + 1);
  date.setHours(hour, Number(minuteText ?? 0), 0, 0);
  const recurrence = recurrenceText?.toLowerCase().includes('day') || recurrenceText?.toLowerCase().includes('morning') ? 'daily' : recurrenceText?.toLowerCase().includes('month') ? 'monthly' : recurrenceText?.toLowerCase().includes('week') || recurrenceText ? 'weekly' : 'once';
  const title = rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1);
  return { type: 'proposal', message: `Task: ${title}\nDue: ${date.toLocaleString()}\nReminder: At due time\nRepeat: ${recurrence === 'once' ? 'One time' : recurrence}`, action: { type: 'create_task', task: { title, description: null, category: null, priority: 'none', status: 'active', dueAt: date.toISOString(), dueHasTime: true }, reminder: { offset: 'due', customAt: null, recurrence, weekdays: [] } } };
}
