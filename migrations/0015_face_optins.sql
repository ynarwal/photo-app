CREATE TABLE face_optins (
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, guest_id)
);
