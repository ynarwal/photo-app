CREATE TABLE upload_failures (
  event_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX upload_failures_event ON upload_failures (event_id);
