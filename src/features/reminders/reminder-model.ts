import type { FollowupMode } from './followup-policy';

export const recurrenceTypes = ['once', 'daily', 'weekly', 'monthly', 'weekdays'] as const;
export type RecurrenceType = (typeof recurrenceTypes)[number];
export type ReminderOffset = 'due' | '15m' | '1h' | '1d' | 'custom';

export type Reminder = {
  id: string;
  taskId: string;
  offset: ReminderOffset;
  customAt: string | null;
  recurrence: RecurrenceType;
  weekdays: number[]; // JavaScript weekday values: Sunday=0 through Saturday=6.
  timezone: string;
  nextAt: string | null;
  notificationReason?: string;
  notificationRefreshing?: boolean;
  notificationVerification?: "verified" | "unverified" | "stale";
  notificationVerifiedAt?: string;
  nextNotificationAt?: string | null;
  nextNotificationKind?: 'initial' | 'automatic' | 'snooze' | null;
  notificationId: string | null;
  status: 'scheduled' | 'unscheduled' | 'disabled';
  snoozedUntil: string | null;
  followupMode?: FollowupMode | null;
  followupIntervalMinutes?: number | null;
  occurrenceKey?: string | null;
  policyGeneration?: number;
  createdAt: string;
  updatedAt: string;
};

export type ReminderInput = Pick<Reminder, 'offset' | 'customAt' | 'recurrence' | 'weekdays'> & Pick<Reminder, 'followupMode' | 'followupIntervalMinutes'>;

export function nextOccurrence(input: ReminderInput, dueAt: string | null, dueHasTime: boolean, now: Date, timeZone: string): string | null {
  let date: Date | null = input.offset === 'custom' && input.customAt ? new Date(input.customAt) : dueAt ? new Date(dueAt) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  if (input.offset === '15m') date = new Date(date.getTime() - 15 * 60000);
  if (input.offset === '1h') date = new Date(date.getTime() - 60 * 60000);
  if (input.offset === '1d') date = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, date.getHours(), date.getMinutes());
  const baseDate: Date = date;
  let recurrenceYear = baseDate.getFullYear();
  let recurrenceMonth = baseDate.getMonth();
  if (input.recurrence === 'once') return date > now ? date.toISOString() : null;
  if (!dueHasTime && input.offset !== 'custom') date.setHours(9, 0, 0, 0);
  const anchorDay = date.getDate();
  for (let i = 0; i < 800; i++) {
    if (date > now && (input.recurrence !== 'weekdays' || input.weekdays.includes(date.getDay()))) return date.toISOString();
    if (input.recurrence === 'daily' || input.recurrence === 'weekdays') date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, date.getHours(), date.getMinutes());
    if (input.recurrence === 'weekly') date = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7, date.getHours(), date.getMinutes());
    if (input.recurrence === 'monthly') {
      recurrenceMonth += 1;
      if (recurrenceMonth > 11) { recurrenceMonth = 0; recurrenceYear += 1; }
      const nextMonth = new Date(recurrenceYear, recurrenceMonth, 1);
      const lastDay = new Date(recurrenceYear, recurrenceMonth + 1, 0).getDate();
      date = new Date(recurrenceYear, recurrenceMonth, Math.min(anchorDay, lastDay), date.getHours(), date.getMinutes());
    }
  }
  return null;
}

export function snoozeTarget(option: '15m' | '1h' | 'tomorrow', now: Date): Date {
  const target = new Date(now);
  if (option === '15m') target.setMinutes(target.getMinutes() + 15);
  else if (option === '1h') target.setHours(target.getHours() + 1);
  else target.setDate(target.getDate() + 1);
  return target;
}
