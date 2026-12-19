-- photo_map: 1 when the event saves where new photos were taken, for a map of them.
ALTER TABLE events ADD COLUMN photo_map INTEGER NOT NULL DEFAULT 0;
-- Where the photo was taken, in degrees. Both are null when the phone didn't share it or the event didn't save it.
ALTER TABLE photos ADD COLUMN latitude REAL;
ALTER TABLE photos ADD COLUMN longitude REAL;
ALTER TABLE pending_uploads ADD COLUMN latitude REAL;
ALTER TABLE pending_uploads ADD COLUMN longitude REAL;
