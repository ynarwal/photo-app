-- Migration number: 0056 	 2026-12-21T00:00:00.000Z
-- One row per Stripe payment for a pack or a gift, so a refund of that payment can find its credits.
-- payment_intent is null when Stripe sent none. Packs and gifts from before this table get a row when they are refunded.
-- refunded_at is set once Stripe says the payment was refunded in full, so a late repeat of the purchase adds nothing back.
CREATE TABLE credit_payments (
  stripe_session_id TEXT PRIMARY KEY,
  payment_intent TEXT UNIQUE,
  refunded_at INTEGER
);
