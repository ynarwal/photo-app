-- Migration number: 0060 	 2026-12-21T11:48:36.305Z
-- A member may manage every event of the site. Emails are stored lowercase, as sign-in stores them.
CREATE TABLE site_members (
  site_id INTEGER NOT NULL REFERENCES sites(id),
  email TEXT NOT NULL CHECK (email = lower(trim(email))),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (site_id, email)
);

CREATE INDEX site_members_email ON site_members(email);
