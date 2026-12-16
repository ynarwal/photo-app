-- The paid plan whose guest limit the host was last emailed about passing. Null until sent; a bigger tier can be emailed again.
ALTER TABLE events ADD COLUMN tier_limit_emailed_plan TEXT;
