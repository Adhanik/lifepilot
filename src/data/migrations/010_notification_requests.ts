/** Additive ledger: elapsed means the scheduled time passed, not proof of delivery. */
export const addNotificationRequests = `
CREATE TABLE notification_requests (
  identifier TEXT PRIMARY KEY NOT NULL,
  reminder_id TEXT NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  occurrence_key TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('initial','automatic','snooze')),
  scheduled_at TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('planned','scheduled','elapsed','cancelled','failed')),
  policy_key TEXT NOT NULL DEFAULT ''
);
CREATE INDEX notification_requests_occurrence_idx ON notification_requests(reminder_id, occurrence_key);
INSERT OR IGNORE INTO notification_requests
  (identifier, reminder_id, occurrence_key, kind, scheduled_at, state)
SELECT notification_id, reminder_id, occurrence_key, notification_kind, next_followup_at, 'planned'
FROM reminder_occurrences
WHERE notification_id IS NOT NULL AND next_followup_at IS NOT NULL AND notification_kind IS NOT NULL AND status = 'pending';
`;
