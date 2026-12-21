-- Migration number: 0055 	 2026-12-21T00:49:18.504Z
-- The currency Stripe charged in. Payments made before local prices were all in US dollars.
ALTER TABLE payments ADD COLUMN currency TEXT NOT NULL DEFAULT 'usd';
