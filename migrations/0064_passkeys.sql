-- Hosts' passkeys, each for the hostname it was made on, and the one-time challenges they sign.
CREATE TABLE passkeys (
  credential_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  rp_id TEXT NOT NULL,
  user_handle TEXT NOT NULL,
  public_key TEXT NOT NULL,
  algorithm TEXT NOT NULL,
  device TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX passkeys_by_email ON passkeys (email);

CREATE TABLE passkey_challenges (
  challenge TEXT PRIMARY KEY,
  purpose TEXT NOT NULL,
  email TEXT,
  user_handle TEXT,
  ip TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX passkey_challenges_by_ip ON passkey_challenges (ip);
