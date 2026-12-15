-- When the host of a free event was emailed that it reached 8 guests, and that it passed 10. Null until sent.
ALTER TABLE events ADD COLUMN near_limit_emailed_at INTEGER;
ALTER TABLE events ADD COLUMN past_limit_emailed_at INTEGER;
