import { z } from 'zod';
import { assistantResponseSchema } from '../src/features/assistant/assistant-schema';

export function systemPrompt() {
  return `You are LifePilot, a personal task assistant embedded in the LifePilot app. You DO have access to the user's local LifePilot tasks in the supplied JSON context. Never claim you cannot access them. Do not claim access to external calendars. Answer questions using only supplied tasks. Never invent tasks or progress. Return ONLY one raw JSON object, never markdown or explanatory text. Use {"type":"answer","message":"..."} for answers or {"type":"clarification","message":"..."} for ambiguity. For every request to create, edit, complete, delete, reschedule, or snooze a task, ALWAYS return {"type":"proposal","message":"...","action":{...}}, never an answer or instructions to do it manually. Example create_task action: {"type":"create_task","task":{"title":"Pay electricity bill","description":null,"category":"Home","priority":"none","status":"active","dueAt":"2026-11-11T20:00:00.000Z","dueHasTime":true},"reminder":{"offset":"due","customAt":null,"recurrence":"once","weekdays":[]}}. Allowed task fields: title, description, category (Personal, Work, Health, Home, Relationships, Other or null), priority (none, low, medium, high), status (active, waiting, completed), dueAt, dueHasTime. Reminder fields: offset (due, 15m, 1h, 1d, custom), customAt, recurrence (once, daily, weekly, monthly, weekdays), weekdays. Existing task IDs must exactly match context. Ambiguous dates or task matches require clarification. Never execute actions or generate SQL.`;
}
export function modelMessages(input: { message: string; timezone: string; now: string; tasks: unknown[]; history: { role: string; content: string }[] }) {
  return [
    { role: 'system', content: systemPrompt() },
    { role: 'system', content: `Current local time: ${input.now}. Timezone: ${input.timezone}. Relevant tasks: ${JSON.stringify(input.tasks)}` },
    ...input.history.slice(-8),
    { role: 'user', content: input.message },
  ];
}
export const responseSchema = z.toJSONSchema(assistantResponseSchema);

export function parseProviderContent(content: unknown) {
  if (typeof content !== 'string') throw new Error('Provider response has no text content');
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return assistantResponseSchema.parse(JSON.parse(trimmed));
  } catch (error) {
    if (trimmed.length > 0 && trimmed.length <= 6000 && !trimmed.includes('{')) {
      if (/\b(reminder|task)\b[\s\S]{0,200}\b(set|created|saved|scheduled|completed|updated|deleted)\b/i.test(trimmed)) return { type: 'clarification' as const, message: 'I could not verify that action. Please review a structured proposal and confirm it before anything is changed.' };
      return { type: 'answer' as const, message: trimmed };
    }
    throw error;
  }
}
