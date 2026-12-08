CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  host_email TEXT NOT NULL,
  name TEXT NOT NULL,
  event_date TEXT NOT NULL,
  share_token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

CREATE INDEX events_host_email ON events (host_email);
