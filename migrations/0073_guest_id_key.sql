-- Secrets the Worker keeps for itself, such as the key that signs guest ids. Never sent to a browser.
CREATE TABLE signing_keys (
  name TEXT PRIMARY KEY,
  secret TEXT NOT NULL
);

INSERT INTO signing_keys (name, secret) VALUES ('guest_id', lower(hex(randomblob(32))));
