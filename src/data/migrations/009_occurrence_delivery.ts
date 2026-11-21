export const addOccurrenceDelivery = `
ALTER TABLE reminder_occurrences ADD COLUMN notification_kind TEXT
  CHECK (notification_kind IS NULL OR notification_kind IN ('initial', 'automatic', 'snooze'));
ALTER TABLE reminder_occurrences ADD COLUMN initial_delivered_at TEXT;
ALTER TABLE reminder_occurrences ADD COLUMN last_delivery_at TEXT;
`;
