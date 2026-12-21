-- Migration number: 0059 	 2026-12-21T11:25:57.189Z
-- A site is a company with its own web addresses. Events with no site_id belong to the main site.
-- Each site has at most one primary hostname, which is the address its guest links use.
-- Hostnames are stored lowercase with no trailing dot, the form requestHostname gives a request's.
CREATE TABLE sites (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE site_hostnames (
  hostname TEXT PRIMARY KEY CHECK (hostname = lower(hostname) AND hostname NOT LIKE '%.'),
  site_id INTEGER NOT NULL REFERENCES sites(id),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1))
);

CREATE UNIQUE INDEX site_hostnames_one_primary ON site_hostnames(site_id) WHERE is_primary = 1;

ALTER TABLE events ADD COLUMN site_id INTEGER REFERENCES sites(id);
