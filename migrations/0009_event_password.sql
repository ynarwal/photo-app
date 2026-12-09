ALTER TABLE events ADD COLUMN password_hash TEXT;
ALTER TABLE events ADD COLUMN password_salt TEXT;
ALTER TABLE events ADD COLUMN password_version INTEGER NOT NULL DEFAULT 0;
CREATE TABLE password_attempts (
  event_id INTEGER NOT NULL,
  ip TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX password_attempts_lookup ON password_attempts (event_id, ip, attempted_at);
