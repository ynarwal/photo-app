-- The last day of an event that runs for several days. Null for an event on one day.
ALTER TABLE events ADD COLUMN end_date TEXT;
