-- When a limit email to the host last failed to send, so the five-minute job tries it again. Null when none is waiting.
ALTER TABLE events ADD COLUMN limit_email_failed_at INTEGER;
CREATE INDEX events_limit_email_failed ON events (limit_email_failed_at) WHERE limit_email_failed_at IS NOT NULL;
