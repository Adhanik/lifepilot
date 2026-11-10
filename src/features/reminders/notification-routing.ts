export function notificationRoute(taskId: string | undefined, action: string): { type: 'open_task'; taskId: string } | { type: 'complete'; taskId: string } | { type: 'snooze'; taskId: string; option: '15m' | '1h' | 'tomorrow' } | null {
  if (!taskId) return null;
  if (action === 'complete') return { type: 'complete', taskId };
  if (action === 'snooze15') return { type: 'snooze', taskId, option: '15m' };
  if (action === 'snooze1h') return { type: 'snooze', taskId, option: '1h' };
  if (action === 'snoozeTomorrow') return { type: 'snooze', taskId, option: 'tomorrow' };
  return { type: 'open_task', taskId };
}
