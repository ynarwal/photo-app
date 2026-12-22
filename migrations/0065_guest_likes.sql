-- One like per guest. The likes table has one per name, so two guests with the same name shared a like.
-- Its rows don't say which guest they came from, so they still count but no guest can take one back.
CREATE TABLE guest_likes (
  photo_id TEXT NOT NULL REFERENCES photos (id) ON DELETE CASCADE,
  guest_id TEXT NOT NULL,
  guest_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (photo_id, guest_id)
);
