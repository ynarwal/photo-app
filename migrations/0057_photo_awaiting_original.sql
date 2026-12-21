-- Migration number: 0057 	 2026-12-21T00:00:00.000Z
-- 1 while a photo's thumbnail and display copy are stored but its original is still on its way. Every photo from before counts as complete.
ALTER TABLE photos ADD COLUMN awaiting_original INTEGER NOT NULL DEFAULT 0;
