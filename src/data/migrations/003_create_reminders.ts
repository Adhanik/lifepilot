export const createReminders = `
CREATE TABLE reminders (
  id TEXT PRIMARY KEY NOT NULL,
  task_id TEXT NOT NULL UNIQUE REFERENCES tasks(id) ON DELETE CASCADE,
  offset TEXT NOT NULL CHECK (offset IN ('due', '15m', '1h', '1d', 'custom')),
  custom_at TEXT,
  recurrence TEXT NOT NULL DEFAULT 'once' CHECK (recurrence IN ('once', 'daily', 'weekly', 'monthly', 'weekdays')),
  weekdays TEXT NOT NULL DEFAULT '[]',
  timezone TEXT NOT NULL,
  next_at TEXT,
  notification_id TEXT,
  status TEXT NOT NULL DEFAULT 'unscheduled' CHECK (status IN ('scheduled', 'unscheduled', 'disabled')),
  snoozed_until TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX reminders_next_at_idx ON reminders(next_at);
CREATE TABLE reminder_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reminder_id TEXT NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  event TEXT NOT NULL CHECK (event IN ('scheduled', 'snoozed', 'completed', 'reopened', 'missed')),
  occurred_at TEXT NOT NULL,
  details TEXT
);
`;
