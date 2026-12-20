export const followupModes = ['gentle', 'balanced', 'persistent'] as const;
export type FollowupMode = (typeof followupModes)[number];
export type QuietHours = { start: string; end: string; timezone: string };
export type FollowupSettings = {
  mode: FollowupMode;
  balancedIntervalMinutes: number;
  persistentIntervalMinutes: number;
  dailyNotificationLimit: number;
  quietHours: QuietHours;
};

export const defaultFollowupSettings: FollowupSettings = {
  mode: 'balanced', balancedIntervalMinutes: 30, persistentIntervalMinutes: 30,
  dailyNotificationLimit: 10, quietHours: { start: '22:00', end: '08:00', timezone: 'UTC' },
};

export type FollowupOccurrence = {
  initialAt: string;
  now: string;
  completed: boolean;
  automaticDelivered: number;
  /** Elapsed automatic attempts today, not confirmed deliveries. Initials and snoozes are excluded. */
  deliveredToday: number;
};

/** Manual snoozes do not consume the automatic daily limit and retain their explicit requested time. */
export function adjustForQuietHours(value: Date, quietHours: QuietHours): Date {
  const start = minutes(quietHours.start);
  const end = minutes(quietHours.end);
  if (start === end) return value;
  const wall = zonedParts(value, quietHours.timezone);
  const current = wall.hour * 60 + wall.minute;
  const overnight = start > end;
  const inQuietHours = overnight ? current >= start || current < end : current >= start && current < end;
  if (!inQuietHours) return value;
  const localDay = (days: number) => {
    const date = new Date(Date.UTC(wall.year, wall.month - 1, wall.day + days));
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
  };
  const today = localDay(0);
  const startToday = zonedDateToUtc({ ...today, hour: Math.floor(start / 60), minute: start % 60 }, quietHours.timezone);
  const endToday = zonedDateToUtc({ ...today, hour: Math.floor(end / 60), minute: end % 60 }, quietHours.timezone);
  if (value.getTime() >= endToday.getTime()) {
    return zonedDateToUtc({ ...localDay(1), hour: Math.floor(end / 60), minute: end % 60 }, quietHours.timezone);
  }
  return endToday;
}

/** Returns at most one next automatic notification; it never creates a catch-up backlog. */
export function nextAutomaticFollowup(
  occurrence: FollowupOccurrence,
  settings: FollowupSettings,
  override?: { mode?: FollowupMode | null; intervalMinutes?: number | null },
): Date | null {
  if (occurrence.completed) return null;
  const mode = override?.mode ?? settings.mode;
  if (mode === 'gentle') return null;
  if (mode === 'balanced' && occurrence.automaticDelivered >= 1) return null;
  const initial = new Date(occurrence.initialAt);
  const now = new Date(occurrence.now);
  if (Number.isNaN(initial.getTime()) || Number.isNaN(now.getTime())) return null;
  const interval = occurrence.automaticDelivered === 0 || mode === 'balanced'
    ? settings.balancedIntervalMinutes
    : override?.intervalMinutes ?? settings.persistentIntervalMinutes;
  const requested = new Date(Math.max(initial.getTime(), now.getTime()) + interval * 60000);
  const next = adjustForQuietHours(requested, settings.quietHours);
  {
    const previousDay = localDay(now, settings.quietHours.timezone);
    const nextDay = localDay(next, settings.quietHours.timezone);
    const delivered = previousDay === nextDay ? occurrence.deliveredToday : 0;
    if (delivered + 1 > settings.dailyNotificationLimit) return null;
  }
  return next;
}

function minutes(value: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) throw new Error('Quiet hours must use 24-hour HH:MM values.');
  return Number(match[1]) * 60 + Number(match[2]);
}

type WallParts = { year: number; month: number; day: number; hour: number; minute: number };
const wallFormatters = new Map<string, Intl.DateTimeFormat>();
function zonedParts(date: Date, timezone: string): WallParts {
  if(!wallFormatters.has(timezone))wallFormatters.set(timezone,new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }));
  const parts = wallFormatters.get(timezone)!.formatToParts(date);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { year: Number(value.year), month: Number(value.month), day: Number(value.day), hour: Number(value.hour), minute: Number(value.minute) };
}
function localDay(date: Date, timezone: string): string {
  const parts = zonedParts(date, timezone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function zonedDateToUtc(parts: WallParts, timezone: string): Date {
  const wallTimestamp = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  const candidates = new Set<number>();
  for (let offset = -14; offset <= 14; offset += 0.25) candidates.add(wallTimestamp - offset * 3600000);
  const exact = [...candidates].filter((timestamp) => wallTimestampOf(new Date(timestamp), timezone) === wallTimestamp).sort((a, b) => a - b);
  if (exact.length) return new Date(exact[0]);
  // A DST-skipped local time resolves to the next valid instant.
  for (const candidate of [...candidates].sort((a, b) => a - b)) {
    for (let timestamp = candidate; timestamp < candidate + 6 * 3600000; timestamp += 60000) {
      const wall = wallTimestampOf(new Date(timestamp), timezone);
      if (wall > wallTimestamp && wallTimestampOf(new Date(timestamp - 60000), timezone) < wallTimestamp) return new Date(timestamp);
    }
  }
  throw new Error('Could not resolve the local notification time.');
}
function wallTimestampOf(date: Date, timezone: string): number {
  const actual = zonedParts(date, timezone);
  return Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute);
}

/** Next local calendar boundary, including DST/half-hour zones. */
export function nextLocalDayStart(at: Date, timezone: string): Date {
  const wall=zonedParts(at,timezone);const next=new Date(Date.UTC(wall.year,wall.month-1,wall.day+1));
  return zonedDateToUtc({year:next.getUTCFullYear(),month:next.getUTCMonth()+1,day:next.getUTCDate(),hour:0,minute:0},timezone);
}
