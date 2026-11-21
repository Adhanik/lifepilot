export const addFollowupPolicies = `
CREATE TABLE app_settings (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  followup_mode TEXT NOT NULL DEFAULT 'balanced' CHECK (followup_mode IN ('gentle', 'balanced', 'persistent')),
  balanced_interval_minutes INTEGER NOT NULL DEFAULT 60 CHECK (balanced_interval_minutes BETWEEN 15 AND 1440),
  persistent_interval_minutes INTEGER NOT NULL DEFAULT 120 CHECK (persistent_interval_minutes BETWEEN 15 AND 1440),
  daily_notification_limit INTEGER NOT NULL DEFAULT 3 CHECK (daily_notification_limit BETWEEN 1 AND 20),
  quiet_start TEXT NOT NULL DEFAULT '22:00',
  quiet_end TEXT NOT NULL DEFAULT '08:00',
  timezone TEXT NOT NULL
);
INSERT INTO app_settings (id, timezone) VALUES (1, 'UTC');

ALTER TABLE reminders ADD COLUMN followup_mode TEXT
  CHECK (followup_mode IS NULL OR followup_mode IN ('gentle', 'balanced', 'persistent'));
ALTER TABLE reminders ADD COLUMN followup_interval_minutes INTEGER
  CHECK (followup_interval_minutes IS NULL OR followup_interval_minutes BETWEEN 15 AND 1440);
ALTER TABLE reminders ADD COLUMN occurrence_key TEXT;
ALTER TABLE reminders ADD COLUMN policy_generation INTEGER NOT NULL DEFAULT 1 CHECK (policy_generation > 0);

CREATE TABLE reminder_occurrences (
  id TEXT PRIMARY KEY NOT NULL,
  reminder_id TEXT NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  occurrence_key TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  completed_at TEXT,
  auto_followups_delivered INTEGER NOT NULL DEFAULT 0 CHECK (auto_followups_delivered >= 0),
  auto_followups_scheduled INTEGER NOT NULL DEFAULT 0 CHECK (auto_followups_scheduled >= 0),
  next_followup_at TEXT,
  notification_id TEXT,
  snoozed_until TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (reminder_id, occurrence_key)
);
CREATE INDEX reminder_occurrences_schedule_idx ON reminder_occurrences(reminder_id, scheduled_at);

CREATE TABLE notification_events (
  request_id TEXT NOT NULL,
  action_identifier TEXT NOT NULL,
  task_id TEXT NOT NULL,
  reminder_id TEXT,
  occurrence_key TEXT,
  processed_at TEXT NOT NULL,
  PRIMARY KEY (request_id, action_identifier)
);

CREATE TABLE followup_suggestions (
  id TEXT PRIMARY KEY NOT NULL,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  occurrence_key TEXT NOT NULL,
  suggested_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'offered' CHECK (status IN ('offered', 'accepted', 'dismissed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (task_id, occurrence_key, suggested_at)
);
`;
