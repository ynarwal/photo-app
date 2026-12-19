-- flag_photos: 1 when AI checks each new guest photo. flag_emailed_at: when the host was last emailed about a flagged one.
ALTER TABLE events ADD COLUMN flag_photos INTEGER NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN flag_emailed_at INTEGER;
-- Why the check hid a photo: 'nudity', 'violence', 'hate' or 'unchecked'. Null when it didn't.
ALTER TABLE photos ADD COLUMN flag TEXT;
