-- When the last try to notify this device failed. Null once one gets through.
ALTER TABLE push_subscriptions ADD COLUMN failed_at INTEGER;
ALTER TABLE guest_push_subscriptions ADD COLUMN failed_at INTEGER;
