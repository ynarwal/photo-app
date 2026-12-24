-- When an upload the event doesn't need gave its room back. Null while it still holds room.
ALTER TABLE pending_uploads ADD COLUMN room_freed_at INTEGER;
