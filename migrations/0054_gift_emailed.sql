-- Migration number: 0054 	 2026-12-20T23:23:42.938Z
-- When the recipient's email was sent, or is being sent. NULL means it's still owed. Gifts made before this column
-- get 0, since their email was already tried once, and new gifts are inserted with NULL.
ALTER TABLE gifts ADD COLUMN emailed_at INTEGER DEFAULT 0;
