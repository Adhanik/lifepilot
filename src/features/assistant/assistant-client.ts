import Constants from 'expo-constants';
import { assistantResponseSchema, AssistantResponse } from './assistant-schema';
import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';
import { groupTasks } from '@/features/tasks/task-utils';

export async function requestAssistant(message: string, tasks: Task[], reminders: Record<string, Reminder>, history: { role: string; content: string }[]): Promise<AssistantResponse> {
  const hostUri = Constants.expoConfig?.hostUri;
  const host = hostUri?.split(':')[0] ?? '127.0.0.1';
  const url = process.env.EXPO_PUBLIC_AI_GATEWAY_URL ?? `http://${host}:8787/v1/assistant`;
  const groups = groupTasks(tasks);
  const relevant = message.toLowerCase().includes('complete') || message.toLowerCase().includes('completed') ? groups.completed : tasks.filter((task) => task.status !== 'completed');
  const response = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(35000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, now: new Date().toISOString(), history: history.slice(-8), tasks: relevant.slice(0, 50).map((task) => ({ ...task, reminder: reminders[task.id] ?? null })) }) });
  if (!response.ok) throw new Error(response.status === 429 ? 'Too many requests. Please wait a moment.' : 'AI is unavailable right now. Your tasks and reminders still work offline.');
  return assistantResponseSchema.parse(await response.json());
}
