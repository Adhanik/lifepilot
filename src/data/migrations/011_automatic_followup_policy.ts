/** Preserve existing preferences; the new allowance excludes initials and snoozes. */
export const automaticFollowupPolicy = `
ALTER TABLE app_settings ADD COLUMN automatic_daily_limit INTEGER NOT NULL DEFAULT 10 CHECK (automatic_daily_limit BETWEEN 1 AND 30);
UPDATE app_settings SET automatic_daily_limit = daily_notification_limit, balanced_interval_minutes = 30, timezone = 'device';
`;
