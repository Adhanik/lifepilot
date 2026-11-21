export const reminderNotificationCategory = 'lifepilot_reminder';

export function initialNotificationContent(taskId: string, reminderId: string, occurrenceKey: string, policyGeneration: number, scheduledAt: string) {
  const identity = { taskId, reminderId, occurrenceKey, policyGeneration };
  if (actionableIdentityIssue(identity)) throw new Error('A notification requires a verified occurrence identity.');
  return { data: { ...identity, followupKind: 'initial', scheduledAt }, categoryIdentifier: reminderNotificationCategory };
}

export const reminderNotificationActions = [
  { identifier: 'done', buttonTitle: 'Done', options: { opensAppToForeground: true } },
  { identifier: 'snooze15', buttonTitle: 'Snooze', options: { opensAppToForeground: true } },
  { identifier: 'stillPending', buttonTitle: 'Still pending', options: { opensAppToForeground: true } },
] as const;

export type ReminderActionIdentifier = (typeof reminderNotificationActions)[number]['identifier'];

export function diagnosticNotificationIdentity(data: Record<string, unknown> | null | undefined) {
  const value = data?.occurrenceKey;
  return {
    dataType: typeof data,
    fields: data ? Object.keys(data).sort() : [],
    occurrenceType: typeof value,
    occurrenceValue: typeof value === 'string' ? value : String(value),
  };
}

export type ActionableNotificationIdentity = {
  taskId: string;
  reminderId: string;
  occurrenceKey: string;
  policyGeneration: number;
};

/** Native actions must never fall back to a task's currently selected occurrence. */
export function actionableIdentityIssue(data: Record<string, unknown> | null | undefined): string | null {
  const { taskId, reminderId, occurrenceKey, policyGeneration } = data ?? {};
  if (typeof taskId !== 'string' || !taskId) return 'task ID';
  if (typeof reminderId !== 'string' || !reminderId) return 'reminder ID';
  if (typeof occurrenceKey !== 'string' || Number.isNaN(new Date(occurrenceKey).getTime()) || new Date(occurrenceKey).toISOString() !== occurrenceKey) return 'occurrence identity';
  if (!Number.isInteger(policyGeneration) || (policyGeneration as number) < 1) return 'policy identity';
  return null;
}

export function parseActionableNotificationIdentity(data: Record<string, unknown> | null | undefined): ActionableNotificationIdentity | null {
  return actionableIdentityIssue(data) ? null : data as unknown as ActionableNotificationIdentity;
}
