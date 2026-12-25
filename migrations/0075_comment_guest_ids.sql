-- Who wrote each comment, so one guest's comments in an hour can be counted. Null for the host and for comments made before.
ALTER TABLE comments ADD COLUMN guest_id TEXT;
CREATE INDEX comments_guest ON comments (guest_id, created_at);
