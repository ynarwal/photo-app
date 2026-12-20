-- How many times each host's assistant asked the AI model on a day (UTC), to cap what it can cost. Earlier days are deleted.
CREATE TABLE agent_calls (
  day TEXT NOT NULL,
  host_email TEXT NOT NULL,
  calls INTEGER NOT NULL,
  PRIMARY KEY (day, host_email)
);
