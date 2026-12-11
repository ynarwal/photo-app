ALTER TABLE photos ADD COLUMN content_hash TEXT;

CREATE UNIQUE INDEX photos_event_content_hash ON photos (event_id, content_hash);
