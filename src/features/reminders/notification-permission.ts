type Permission = { granted: boolean; canAskAgain: boolean };
/** Request only on an explicit save with reminders enabled, never on launch. */
export async function permissionForReminderSave(
  get: () => Promise<Permission>,
  request: () => Promise<Permission>,
): Promise<boolean> {
  const current = await get();
  return current.granted || (current.canAskAgain && (await request()).granted);
}
