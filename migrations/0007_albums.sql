CREATE TABLE albums (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events (id),
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX albums_event ON albums (event_id, id);
ALTER TABLE photos ADD COLUMN album_id INTEGER;
