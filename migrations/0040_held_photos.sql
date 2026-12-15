-- 1 when the photo came from a guest past the event's guest limit: only that guest and the host see it.
ALTER TABLE photos ADD COLUMN held INTEGER NOT NULL DEFAULT 0;
