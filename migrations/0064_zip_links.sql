-- One row per zip opened from an iPhone's Home Screen app: who asked and which photos they chose, until it expires and the nightly job clears it.
CREATE TABLE zip_links (
  token TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id),
  guest_id TEXT,
  sees_everyone INTEGER NOT NULL,
  is_host INTEGER NOT NULL,
  photo_ids TEXT,
  expires_at INTEGER NOT NULL
);
CREATE INDEX zip_links_expires ON zip_links (expires_at);
