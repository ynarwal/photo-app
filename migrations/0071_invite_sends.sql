-- One row per invitation email sent, with the host who sent it in sender, and per request for one from an invite-only event's email page. Kept for a day to limit how many go out.
CREATE TABLE invite_sends (
  sender TEXT,
  ip TEXT,
  email TEXT,
  sent_at INTEGER NOT NULL
);
CREATE INDEX invite_sends_sender ON invite_sends (sender, sent_at);
CREATE INDEX invite_sends_email ON invite_sends (email, sent_at);
CREATE INDEX invite_sends_ip ON invite_sends (ip, sent_at);
