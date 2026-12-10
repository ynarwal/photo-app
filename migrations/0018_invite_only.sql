ALTER TABLE events ADD COLUMN invite_only INTEGER NOT NULL DEFAULT 0;
CREATE TABLE invites (
  event_id INTEGER NOT NULL,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, email)
);
