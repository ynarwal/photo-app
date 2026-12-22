-- How long a video clip plays. Null for a photo.
ALTER TABLE photos ADD COLUMN duration_ms INTEGER;
CREATE INDEX photos_event_duration ON photos (event_id, duration_ms);
-- A clip arrives in parts, so its row keeps the ids R2 gave the unfinished original and compressed copy.
ALTER TABLE pending_uploads ADD COLUMN duration_ms INTEGER;
ALTER TABLE pending_uploads ADD COLUMN declared_clip_bytes INTEGER;
ALTER TABLE pending_uploads ADD COLUMN original_upload_id TEXT;
ALTER TABLE pending_uploads ADD COLUMN clip_upload_id TEXT;
