-- The id of the host's band logo, stored in R2 at events/<event id>/logo/<id>. Null when the event has no logo.
ALTER TABLE events ADD COLUMN logo TEXT;
