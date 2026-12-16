-- One row per paid Stripe Checkout session, so an overpayment or an ignored payment can be found and refunded. No email or card data.
-- applied is 1 when the payment moved the event's plan up, 0 when the plan was already at or above it. Deleted with the event.
CREATE TABLE payments (
  stripe_session_id TEXT PRIMARY KEY,
  event_id INTEGER NOT NULL,
  plan TEXT NOT NULL,
  amount INTEGER NOT NULL,
  applied INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX payments_event_id ON payments (event_id);
