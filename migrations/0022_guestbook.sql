CREATE TABLE guestbook (
  id TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events (id),
  guest_name TEXT NOT NULL,
  body TEXT,
  audio_type TEXT,
  duration_s INTEGER,
  created_at INTEGER NOT NULL,
  CHECK ((body IS NOT NULL AND audio_type IS NULL) OR (body IS NULL AND audio_type IS NOT NULL AND duration_s IS NOT NULL))
);
CREATE INDEX guestbook_event ON guestbook (event_id, created_at);
