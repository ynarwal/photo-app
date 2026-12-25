-- 1 when the signed-in host wrote the comment, so a guest who calls themselves "Host" can't look like them.
ALTER TABLE comments ADD COLUMN by_host INTEGER NOT NULL DEFAULT 0;
