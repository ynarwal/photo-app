-- One row per event bought as a gift. The credit itself is a pack_credits row with the same stripe_session_id,
-- whose buyer_email is the recipient's. note is empty when the gifter wrote none. Rows are kept after the credit is used.
CREATE TABLE gifts (
  id INTEGER PRIMARY KEY,
  stripe_session_id TEXT NOT NULL UNIQUE,
  recipient_email TEXT NOT NULL,
  from_name TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
