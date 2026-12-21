import { cloudAccessToken } from './cloud-auth';
import Constants from 'expo-constants';
import { onCloudRevoked } from './cloud-consent';
import { assistantResponseSchema, AssistantResponse } from './assistant-schema';
import type { Task } from '@/features/tasks/task-model';
import type { Reminder } from '@/features/reminders/reminder-model';
import { localTaskProposal } from './local-proposal';
import { deterministicTaskAnswer } from './task-answers';
export function gatewayUrl(hostUri?: string): string {
  const configured=process.env.EXPO_PUBLIC_AI_GATEWAY_URL;
  if(!__DEV__ && (!configured || !configured.startsWith('https://')))throw new Error('Cloud assistant is currently unavailable. Local commands and reminders still work.');
  return configured ?? `http://${hostUri?.split(':')[0] ?? '127.0.0.1'}:8787/v1/assistant`;
}
export async function requestAssistant(message: string, tasks: Task[], reminders: Record<string, Reminder>, history: { role: string; content: string }[], cancellation?: AbortSignal, authorize?: () => Promise<boolean>, requestId?: string): Promise<AssistantResponse> {
  const hostUri = Constants.expoConfig?.hostUri;
  const proposal = localTaskProposal(message);
  if (proposal) return proposal;
  const deterministic = deterministicTaskAnswer(message, tasks, reminders);
  if (deterministic) return { type: 'answer', message: deterministic };
  const url = gatewayUrl(hostUri);
  const controller = new AbortController();
  const unsubscribe=onCloudRevoked(()=>controller.abort('cancelled'));
  if(cancellation?.aborted)controller.abort('cancelled');
  const timeout = setTimeout(() => controller.abort('timeout'), 40000);
  const cancel = () => controller.abort('cancelled');
  cancellation?.addEventListener('abort', cancel, { once: true });
  const relevant = message.toLowerCase().includes('complete') || message.toLowerCase().includes('completed') ? tasks.filter((task) => task.status === 'completed') : tasks.filter((task) => task.status !== 'completed');
  try {
    if(!authorize || !await authorize())throw new Error('Cloud AI is off. You can enable it in Settings after reviewing what is shared. Local reminder commands still work.');
    controller.signal.throwIfAborted();
    const token = await cloudAccessToken();
    if (token && !url.startsWith('https://')) throw new Error('Secure cloud access is unavailable. Local reminders still work.');
    if (token && !requestId) throw new Error('This cloud request has no retry identity. Please send a new message.');
    controller.signal.throwIfAborted();
    const response = await fetch(url, { method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(requestId ? { 'Idempotency-Key': requestId } : {}) }, body: JSON.stringify({ message, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, now: new Date().toISOString(), history: history.slice(-8).filter(item=>item.role==='user'||item.role==='assistant').map(item=>({role:item.role,content:item.content.slice(0,4000)})), tasks: relevant.slice(0, 50).map(task=>({id:task.id,title:task.title,status:task.status,dueAt:task.dueAt,dueHasTime:task.dueHasTime,revision:task.revision})) }) });
    if (!response.ok) {
      if (response.status === 401) throw new Error('Your cloud session has expired or been revoked. Sign in again in Settings.');
      if (response.status === 403) throw new Error('Cloud access is not enabled for this account. Local reminders still work.');
      if (response.status === 409) throw new Error('This cloud request was already attempted. It will not be sent to the AI provider again. No task changes were made.');
      if (response.status === 503) throw new Error('Cloud assistant is currently unavailable. Local tasks and reminders still work.');
      if (response.status === 502) throw new Error('Cloud assistant could not complete this request. Please try again later.');
      if (response.status === 504) throw new Error('The AI provider timed out. Retry the same request when ready.');
      if (response.status === 429) throw new Error('Cloud allowance or request capacity is currently unavailable. Try later; local reminders still work.');
      throw new Error('The assistant is temporarily unavailable. Your tasks and reminders still work offline.');
    }
    const result=assistantResponseSchema.parse(await response.json());
    // The provider never receives descriptions/category/priority or full reminder state.
    // Do not let a full-shaped update erase those local-only fields.
    if(result.type==='proposal' && result.action.type==='update_task'){
      const targetId=result.action.taskId;
      const original=tasks.find(task=>task.id===targetId);
      if(!original)throw new Error('The task could not be identified. Please ask again.');
      result.action.task={...result.action.task,description:original.description,category:original.category,priority:original.priority,status:original.status};
      const reminder=reminders[original.id];
      if(reminder)result.action.reminder={...reminder};
    }
    return result;
  } catch (error) {
    if (controller.signal.aborted)throw new Error(controller.signal.reason==='timeout'?'The assistant took too long to respond. Please try again later.':'Request cancelled.');
    if (error instanceof Error && !['AbortError', 'TimeoutError'].includes(error.name) && !error.message.toLowerCase().includes('fetch')) throw error;
    if (controller.signal.reason === 'cancelled') throw new Error('Request cancelled.');
    if (controller.signal.reason === 'timeout') throw new Error('The assistant took too long to respond. Please try again later.');
    throw new Error('Cannot reach cloud assistant. Check your connection. Local tasks and reminders still work.');
  } finally { unsubscribe(); clearTimeout(timeout); cancellation?.removeEventListener('abort', cancel); }
}
