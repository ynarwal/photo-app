-- Few photos wait for the host at once, so finding them no longer reads every photo in the event.
CREATE INDEX photos_event_pending ON photos (event_id, created_at) WHERE approved = 0;
CREATE INDEX photos_event_held ON photos (event_id, created_at) WHERE held = 1;
CREATE INDEX photo_reports_open ON photo_reports (photo_id) WHERE resolved_at IS NULL;
