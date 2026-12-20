/** Bounded, content-free diagnostics. Timeouts describe callers, never cancellation. */
export function createOperationMonitor(log: (event: unknown) => void = () => {}) {
  let sequence = 0;
  const active = new Map<string, any>();
  const recent: any[] = [];
  function record(event: any) { recent.push(event); if (recent.length > 100) recent.shift(); log(event); }
  return {
    async run<T>(name: string, operation: () => Promise<T>): Promise<T> {
      const id = `step-${++sequence}`, started = Date.now();
      active.set(id, { id, name, startedAt: new Date(started).toISOString(), started });
      record({ id, name, state: 'started', at: new Date(started).toISOString() });
      try { const result = await operation(); record({ id, name, state: 'completed', durationMs: Date.now()-started }); return result; }
      catch (error) { record({ id, name, state: 'failed', durationMs: Date.now()-started, error: error instanceof Error ? error.name : 'Error' }); throw error; }
      finally { active.delete(id); }
    },
    snapshot: () => ({ active: [...active.values()].map(({started,...item}) => ({...item, durationMs: Date.now()-started})), recent: [...recent] }),
  };
}
export const notificationOperations = createOperationMonitor(event => {
  if (typeof __DEV__ !== 'undefined' && __DEV__) console.info('[LifePilot notification operation]', JSON.stringify(event));
});
