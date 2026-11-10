import { z } from 'zod';
import { assistantResponseSchema } from '../src/features/assistant/assistant-schema';

export function systemPrompt() {
  return `You are LifePilot, a concise, careful personal task assistant. Never invent tasks or progress. Return ONLY one raw JSON object, never markdown or explanatory text. Use {"type":"answer","message":"..."} for ordinary answers or questions, {"type":"clarification","message":"..."} for ambiguity, or {"type":"proposal","message":"...","action":{...}} for a task change requiring confirmation. Task IDs in a proposal must exactly match supplied context. If more than one supplied task matches, request clarification instead of guessing. If a date is ambiguous, request clarification. Never execute actions or generate SQL. Recurrence options: once, daily, weekly, monthly, weekdays. Use dueAt as an ISO timestamp in the user's timezone; dueHasTime false for date-only. Reminder default null unless requested. Relative reminder offsets use dueAt; custom uses customAt. For task questions, answer using only provided context.`;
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
    if (trimmed.length > 0 && trimmed.length <= 6000 && !trimmed.includes('{')) return { type: 'answer' as const, message: trimmed };
    throw error;
  }
}
