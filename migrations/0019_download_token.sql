ALTER TABLE events ADD COLUMN download_token TEXT;
CREATE UNIQUE INDEX events_download_token ON events (download_token);
