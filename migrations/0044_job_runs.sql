-- When each scheduled job last finished without an error. The nightly row starts at the time this migration ran, so a run that never finishes is still noticed.
CREATE TABLE job_runs (name TEXT PRIMARY KEY, finished_at INTEGER);
INSERT INTO job_runs (name, finished_at) VALUES ('nightly', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
