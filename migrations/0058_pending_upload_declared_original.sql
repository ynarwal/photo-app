-- Migration number: 0058 	 2026-12-21T00:00:00.000Z
-- The SHA-256 and size of the original that the phone declared when it starts a photo that sends its small copies first.
ALTER TABLE pending_uploads ADD COLUMN declared_hash TEXT;
ALTER TABLE pending_uploads ADD COLUMN declared_original_bytes INTEGER;
