-- The host's IANA time zone, such as "Europe/London", from where they created the event or last changed its dates. Null when none was found.
ALTER TABLE events ADD COLUMN time_zone TEXT;
