export type ActionScreen = { path: string; taskId?: string; dirty: boolean };
const guards = new Map<symbol, () => ActionScreen>();
export function registerActionScreen(read: () => ActionScreen) { const key = Symbol(); guards.set(key, read); return () => { guards.delete(key); }; }
export function canLeaveAfterAction(status: string, scheduled: boolean | undefined, path: string, taskId: string | undefined, screens: ActionScreen[]): boolean {
  if (status !== 'processed' || scheduled === false || screens.some(s => s.dirty)) return false;
  return path === '/tasks/new' || (!!taskId && path === `/tasks/${taskId}`);
}
export function actionScreens() { return [...guards.values()].map(read => read()); }
