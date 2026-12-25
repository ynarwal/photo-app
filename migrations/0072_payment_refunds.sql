-- One row per Stripe payment for one event's plan, kept so money can be given back. No email or card data. Rows outlive their event.
-- payment_intent is the Stripe payment a refund names, or null when Stripe sent none.
-- plan_before is the plan the event had when the payment arrived, or null when the event was already gone.
-- returned_cents is what the app gave back by itself, because the payment bought nothing or cost more than was due.
-- refunded_at is set once Stripe says the whole payment was refunded, and the event went back to plan_before.
CREATE TABLE payment_refunds (
  stripe_session_id TEXT PRIMARY KEY,
  payment_intent TEXT UNIQUE,
  plan_before TEXT,
  returned_cents INTEGER,
  returned_at INTEGER,
  refunded_at INTEGER
);
