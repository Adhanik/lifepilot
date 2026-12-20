import type { FollowupSettings } from './followup-policy';
/** Serialize persistence only. Native work remains on its existing mutation lane. */
export function createSettingsSaver(
  persist: (settings: FollowupSettings) => Promise<void>,
  publish: (settings: FollowupSettings) => void,
  reconcile: () => Promise<unknown>,
  feedback: (message: string) => void,
) {
  let writes: Promise<unknown> = Promise.resolve(), revision = 0;
  return (settings: FollowupSettings): Promise<void> => {
    const version = ++revision;
    const saved = writes.catch(() => undefined).then(async () => {
      await persist(settings);
      publish(settings);
      if (version === revision) feedback('Settings saved. Notification update pending.');
      void Promise.resolve().then(reconcile).then(() => {
        if (version === revision) feedback('Settings saved. Notification reconciliation completed.');
      }, error => {
        if (version === revision) feedback(String(error?.message).includes('pending')
          ? 'Settings saved. Notification update is still pending; it has not been cancelled.'
          : 'Settings saved. Notification update failed; retry reconciliation.');
      });
    });
    writes = saved;
    return saved;
  };
}
