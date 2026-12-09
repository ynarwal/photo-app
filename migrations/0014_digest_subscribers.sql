CREATE TABLE digest_subscribers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id),
  email TEXT NOT NULL,
  guest_id TEXT,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  last_sent_at INTEGER NOT NULL,
  UNIQUE (event_id, email)
);
