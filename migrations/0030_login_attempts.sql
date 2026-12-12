CREATE TABLE login_attempts (
  ip TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);

CREATE INDEX login_attempts_lookup ON login_attempts (ip, attempted_at);
