-- Limits per internet connection, so clearing cookies doesn't reset them. The id is a keyed hash,
-- never the IP address itself. Old rows are deleted once they no longer limit anything.
CREATE TABLE connections (
  id            TEXT PRIMARY KEY,
  day           TEXT NOT NULL,               -- UTC date that day_count belongs to
  day_count     INTEGER NOT NULL DEFAULT 0,
  blocked_until INTEGER NOT NULL DEFAULT 0   -- no new age checks before this time (ms)
);
