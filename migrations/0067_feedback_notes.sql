CREATE TABLE feedback_notes (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  email TEXT,
  answer TEXT,
  created_at INTEGER NOT NULL,
  emailed_at INTEGER
);
CREATE INDEX feedback_notes_emailed_at ON feedback_notes (emailed_at);
CREATE TABLE feedback_attempts (
  ip TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);
CREATE INDEX feedback_attempts_lookup ON feedback_attempts (ip, attempted_at);
