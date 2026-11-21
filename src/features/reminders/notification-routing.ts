export function notificationRoute(taskId: string | undefined, action: string): { type: 'open_task'; taskId: string } | { type: 'done'; taskId: string } | { type: 'snooze'; taskId: string; option: '15m' } | { type: 'still_pending'; taskId: string } | null {
  if (!taskId) return null;
  if (action === 'done') return { type: 'done', taskId };
  if (action === 'snooze15') return { type: 'snooze', taskId, option: '15m' };
  if (action === 'stillPending') return { type: 'still_pending', taskId };
  return { type: 'open_task', taskId };
}
