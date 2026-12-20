-- One row per event in a prepaid pack. A host uses one to upgrade an event without paying again.
-- number is 1 to the pack's size, so a repeated Stripe webhook can't add the same credit twice.
-- event_id and used_at are null until the credit is used. Rows outlive their event, so deleting it doesn't give the credit back.
CREATE TABLE pack_credits (
  id INTEGER PRIMARY KEY,
  stripe_session_id TEXT NOT NULL,
  number INTEGER NOT NULL,
  buyer_email TEXT NOT NULL,
  plan TEXT NOT NULL,
  event_id INTEGER,
  used_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (stripe_session_id, number)
);
CREATE INDEX pack_credits_buyer_email ON pack_credits (buyer_email);
