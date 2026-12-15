-- Events that exist before pricing keep the default; new events are created on the free plan.
ALTER TABLE events ADD COLUMN plan TEXT NOT NULL DEFAULT 'before_pricing';

CREATE TABLE event_guests (
  event_id INTEGER NOT NULL,
  guest_id TEXT NOT NULL,
  counted_at INTEGER NOT NULL,
  PRIMARY KEY (event_id, guest_id)
);
