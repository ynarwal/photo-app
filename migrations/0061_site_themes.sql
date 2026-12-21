-- Migration number: 0061 	 2026-12-21T11:52:20.802Z
-- Every saved version of a company's theme. The highest version is the live one, so going back means saving an older theme again.
-- The theme is JSON that src/core/theme.ts parses. Its files live in R2 under sites/<site_id>/.
CREATE TABLE site_themes (
  site_id INTEGER NOT NULL REFERENCES sites(id),
  version INTEGER NOT NULL,
  theme TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (site_id, version)
);
