-- The plan whose photo limit the host was last emailed about getting close to. Null until sent; a bigger tier can be emailed again.
ALTER TABLE events ADD COLUMN photo_limit_emailed_plan TEXT;
