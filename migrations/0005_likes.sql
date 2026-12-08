CREATE TABLE likes (
  photo_id TEXT NOT NULL REFERENCES photos (id) ON DELETE CASCADE,
  guest_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (photo_id, guest_name)
);
