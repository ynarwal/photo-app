CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events (id),
  guest_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX photos_event_created ON photos (event_id, created_at);
