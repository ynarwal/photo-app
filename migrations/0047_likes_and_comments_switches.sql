-- Whether guests can like and comment on photos. The host can turn each off; likes and comments already made are kept.
ALTER TABLE events ADD COLUMN likes_enabled INTEGER NOT NULL DEFAULT 1;
ALTER TABLE events ADD COLUMN comments_enabled INTEGER NOT NULL DEFAULT 1;
