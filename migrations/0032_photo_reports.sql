CREATE TABLE photo_reports (
  photo_id TEXT NOT NULL,
  guest_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  PRIMARY KEY (photo_id, guest_id)
);
