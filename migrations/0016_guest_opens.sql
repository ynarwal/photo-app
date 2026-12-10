CREATE TABLE guest_opens (
  event_id INTEGER NOT NULL,
  guest_id TEXT NOT NULL,
  opened_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, guest_id)
);
