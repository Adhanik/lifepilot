import Constants from 'expo-constants';
import { assistantResponseSchema, AssistantResponse } from './assistant-schema';
import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';
import { localTaskProposal } from './local-proposal';
import { deterministicTaskAnswer } from './task-answers';
export function gatewayUrl(hostUri?: string): string {
  return process.env.EXPO_PUBLIC_AI_GATEWAY_URL ?? `http://${hostUri?.split(':')[0] ?? '127.0.0.1'}:8787/v1/assistant`;
}
export async function requestAssistant(message: string, tasks: Task[], reminders: Record<string, Reminder>, history: { role: string; content: string }[], cancellation?: AbortSignal): Promise<AssistantResponse> {
  const hostUri = Constants.expoConfig?.hostUri;
  const proposal = localTaskProposal(message);
  if (proposal) return proposal;
  const deterministic = deterministicTaskAnswer(message, tasks, reminders);
  if (deterministic) return { type: 'answer', message: deterministic };
  const host = hostUri?.split(':')[0] ?? '127.0.0.1';
  const url = gatewayUrl(hostUri);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort('timeout'), 40000);
  const cancel = () => controller.abort('cancelled');
  cancellation?.addEventListener('abort', cancel, { once: true });
  const relevant = message.toLowerCase().includes('complete') || message.toLowerCase().includes('completed') ? tasks.filter((task) => task.status === 'completed') : tasks.filter((task) => task.status !== 'completed');
  try {
    const response = await fetch(url, { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, now: new Date().toISOString(), history: history.slice(-8), tasks: relevant.slice(0, 50).map((task) => ({ ...task, reminder: reminders[task.id] ?? null })) }) });
    if (!response.ok) {
      if (response.status === 503) throw new Error('The AI provider is not configured on the local gateway. Follow backend/README.md to configure it.');
      if (response.status === 502) throw new Error('The AI provider rejected the request or returned an invalid response. Check its configuration and try again.');
      if (response.status === 504) throw new Error('The AI provider timed out. Retry the same request when ready.');
      if (response.status === 429) throw new Error('Too many requests. Please wait a moment.');
      throw new Error('The assistant is temporarily unavailable. Your tasks and reminders still work offline.');
    }
    return assistantResponseSchema.parse(await response.json());
  } catch (error) {
    if (error instanceof Error && !['AbortError', 'TimeoutError'].includes(error.name) && !error.message.toLowerCase().includes('fetch')) throw error;
    if (controller.signal.reason === 'cancelled') throw new Error('Request cancelled.');
    if (controller.signal.reason === 'timeout') throw new Error('The assistant took too long to respond. Check the provider and try again.');
    throw new Error('Cannot reach the LifePilot gateway. Start it on your Mac, keep both devices on the same Wi-Fi, and try again.');
  } finally { clearTimeout(timeout); cancellation?.removeEventListener('abort', cancel); }
}
