CREATE TABLE photo_uploaders (
  photo_id TEXT NOT NULL,
  guest_id TEXT NOT NULL,
  PRIMARY KEY (photo_id, guest_id)
);
