import type { AssistantResponse } from './assistant-schema';
export type DayPreference = 'today' | 'tomorrow' | 'next_week' | 'next_weekend';
export type IntentTime = { kind: 'exact' | 'morning' | 'missing'; hour?: number; minute?: number; provenance: 'provided' | 'missing' };
export type StructuredIntent = { title: string; reminderRequested: boolean; day: DayPreference | null; time: IntentTime; recurrence: 'once' | 'daily' | 'weekly' | 'monthly' };

export function dateForPreference(day: DayPreference, now: Date, suggested = false): Date {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (day === 'tomorrow') date.setDate(date.getDate() + 1);
  if (day === 'next_week') {
    const daysUntilNextMonday = (8 - date.getDay()) % 7 || 7;
    date.setDate(date.getDate() + daysUntilNextMonday + (suggested ? 1 : 0));
  }
  if (day === 'next_weekend') {
    const daysUntilSaturday = (6 - date.getDay() + 7) % 7;
    date.setDate(date.getDate() + daysUntilSaturday + 7);
  }
  return date;
}

export function intentProposal(intent: StructuredIntent, now: Date): AssistantResponse {
  const suggested = intent.time.kind !== 'exact' || intent.day === 'next_week' || intent.day === 'next_weekend';
  const day = intent.day ?? 'today';
  const date = dateForPreference(day, now, true);
  if (intent.time.kind === 'exact') date.setHours(intent.time.hour ?? 0, intent.time.minute ?? 0, 0, 0);
  else date.setHours(9, 0, 0, 0);
  return {
    type: 'proposal',
    message: `Task: ${intent.title}\n${suggested ? 'Suggested time' : 'Due'}: ${date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })} at ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}\nReminder: ${intent.reminderRequested ? 'At due time' : 'No reminder'}\nRepeat: ${intent.recurrence === 'once' ? 'One time' : intent.recurrence}`,
    action: { type: 'create_task', task: { title: intent.title, description: null, category: null, priority: 'none', status: 'active', dueAt: date.toISOString(), dueHasTime: true }, reminder: intent.reminderRequested ? { offset: 'due', customAt: null, recurrence: intent.recurrence, weekdays: [] } : null },
  };
}
