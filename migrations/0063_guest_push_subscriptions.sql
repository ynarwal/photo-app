-- When a photo that waited for approval or an upgrade was shown to guests. Empty for one shown as it was added.
ALTER TABLE photos ADD COLUMN shared_at INTEGER;
CREATE INDEX photos_event_shared ON photos (event_id, shared_at) WHERE shared_at IS NOT NULL;

-- Each device a guest turned photo notifications on for, with what let them into the event at the time.
CREATE TABLE guest_push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events(id),
  guest_id TEXT NOT NULL,
  share_token TEXT NOT NULL,
  password_version INTEGER NOT NULL,
  invite_token TEXT,
  icon TEXT,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  notified_at INTEGER NOT NULL,
  UNIQUE (event_id, endpoint)
);
