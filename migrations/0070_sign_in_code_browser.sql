ALTER TABLE login_tokens ADD COLUMN browser_hash TEXT;

CREATE TABLE login_code_attempts (
  ip TEXT NOT NULL,
  attempted_at INTEGER NOT NULL
);

CREATE INDEX login_code_attempts_lookup ON login_code_attempts (ip, attempted_at);
