-- Who left each guestbook entry, so one guest's entries in an hour can be counted. Null for the host and for entries left before.
ALTER TABLE guestbook ADD COLUMN guest_id TEXT;
CREATE INDEX guestbook_guest ON guestbook (guest_id, event_id, created_at);
