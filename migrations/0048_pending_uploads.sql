-- One row per photo a browser was given links to send straight to R2, until the photo is recorded or the nightly job clears it.
CREATE TABLE pending_uploads (
  id TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL,
  guest_id TEXT NOT NULL,
  content_type TEXT NOT NULL,
  album_id INTEGER,
  width INTEGER,
  height INTEGER,
  taken_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX pending_uploads_event_guest ON pending_uploads (event_id, guest_id, created_at);
