-- The logo and colour a host with a pack saves once, copied onto each event they use a prepaid event on.
-- logo is the id of a file kept at brands/<logo>. Either is null until the host saves it.
CREATE TABLE host_brands (
  email TEXT PRIMARY KEY,
  logo TEXT,
  wrapper TEXT
);
