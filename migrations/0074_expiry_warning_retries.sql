-- An expiry warning the email provider refused is tried again by the five-minute job a few times within the hour.
-- When it last failed, and how many times it has failed since the nightly run before that.
ALTER TABLE events ADD COLUMN warning_failed_at INTEGER;
ALTER TABLE events ADD COLUMN warning_failures INTEGER NOT NULL DEFAULT 0;
