-- Each like or unlike a guest makes, so one guest's in an hour can be counted. Rows older than an hour are cleared.
CREATE TABLE like_attempts (
  event_id INTEGER NOT NULL,
  guest_id TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX like_attempts_lookup ON like_attempts (event_id, guest_id, attempted_at);
