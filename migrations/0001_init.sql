CREATE TABLE users (
  id         TEXT PRIMARY KEY,
  status     TEXT NOT NULL DEFAULT 'new',  -- new | adult | blocked
  memory     TEXT NOT NULL DEFAULT '',     -- short notes about the user, written by the LLM
  care_until INTEGER NOT NULL DEFAULT 0,   -- no flirting before this time (ms), after a crisis message
  day        TEXT NOT NULL DEFAULT '',     -- UTC date that day_count belongs to
  day_count  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE messages (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  role    TEXT NOT NULL,                   -- user | assistant
  content TEXT NOT NULL
);
CREATE INDEX messages_by_user ON messages (user_id, id);
