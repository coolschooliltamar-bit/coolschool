-- Aluma D1 schema (prototype). The full model is in aluma-spec/03-database.md.
-- Only data of real Google accounts is stored; demo accounts stay in the browser.
CREATE TABLE IF NOT EXISTS users (
  sub        TEXT PRIMARY KEY,          -- Google account id (no name, no e-mail stored)
  first_seen TEXT NOT NULL,
  last_seen  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_docs (
  user_sub   TEXT NOT NULL,
  collection TEXT NOT NULL,             -- convs | memories | settings | game
  data       TEXT NOT NULL,             -- JSON
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_sub, collection)
);
CREATE TABLE IF NOT EXISTS usage (
  key   TEXT NOT NULL,                  -- u:<sub> | ip:<address> | total
  day   TEXT NOT NULL,                  -- YYYY-MM-DD (UTC)
  count INTEGER NOT NULL,
  PRIMARY KEY (key, day)
);
CREATE TABLE IF NOT EXISTS audit_log (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_sub TEXT NOT NULL,
  action   TEXT NOT NULL,
  at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_by_user ON audit_log (user_sub, at);
CREATE TABLE IF NOT EXISTS class_members (   -- opt-in rewards profile shared with one Classroom course
  course_id  TEXT NOT NULL,
  user_sub   TEXT NOT NULL,
  profile    TEXT NOT NULL,            -- JSON: first name, level, card ids, badges (no XP, no grades)
  updated_at TEXT NOT NULL,
  PRIMARY KEY (course_id, user_sub)
);
CREATE TABLE IF NOT EXISTS router_votes (     -- shared learning of the fast-answer router (single word stems only)
  word   TEXT NOT NULL,                -- a word stem, or ~skeleton
  intent TEXT NOT NULL,                -- grades | assignments | …
  voter  TEXT NOT NULL,                -- HMAC of the Google account / network – no e-mail, no IP
  vote   INTEGER NOT NULL,             -- +1 taught, -1 "not what I asked"
  at     TEXT NOT NULL,
  PRIMARY KEY (word, intent, voter)
);
CREATE TABLE IF NOT EXISTS card_trades (      -- card trading offers between members of one Classroom course
  id         TEXT PRIMARY KEY,
  course_id  TEXT NOT NULL,
  from_sub   TEXT NOT NULL,
  to_sub     TEXT NOT NULL,
  give       TEXT NOT NULL,            -- JSON card ids the sender gives (1–3)
  want       TEXT NOT NULL,            -- JSON card ids the sender asks for (1–3)
  status     TEXT NOT NULL,            -- pending | accepted | declined | cancelled | expired
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS trades_from ON card_trades (from_sub, status);
CREATE INDEX IF NOT EXISTS trades_to ON card_trades (to_sub, status);

-- pilot metrics (aggregates only): how much Aluma is used, per day – no person, question text or IP is stored
CREATE TABLE IF NOT EXISTS metrics (
  day   TEXT NOT NULL,                  -- YYYY-MM-DD (UTC)
  event TEXT NOT NULL,                  -- visit | question_fast | question_ai | lesson_done | path_created | tool_used | reminders_opened
  mode  TEXT NOT NULL,                  -- live (Google account) | demo
  count INTEGER NOT NULL,
  PRIMARY KEY (day, event, mode)
);
CREATE TABLE IF NOT EXISTS metrics_users (   -- one row per active user per day; uh is an HMAC that includes the day
  day  TEXT NOT NULL,
  mode TEXT NOT NULL,
  uh   TEXT NOT NULL,
  PRIMARY KEY (day, mode, uh)
);

-- staying signed in. google_grants: one row per user – the Google refresh token, encrypted (AES-GCM, key derived from
-- the GOOGLE_CLIENT_SECRET secret). sessions: one row per signed-in device; id = SHA-256 of the session id the device holds.
CREATE TABLE IF NOT EXISTS google_grants (
  sub     TEXT PRIMARY KEY,
  rt      TEXT NOT NULL,
  scope   TEXT NOT NULL,
  updated TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id        TEXT PRIMARY KEY,
  sub       TEXT NOT NULL,
  created   TEXT NOT NULL,
  last_used TEXT NOT NULL,
  expires   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_sub ON sessions (sub);

-- roles: developer / admin per account identifier. idh = HMAC of g:<Google e-mail> | d:<demo user id> | m:<Israeli ID>;
-- hint is a masked label for the admin list (e.g. "no…@gmail.com", "••••••123"). code_h = HMAC of an admin's personal code.
-- The worker also creates this table on first use.
CREATE TABLE IF NOT EXISTS roles (
  idh        TEXT PRIMARY KEY,
  kind       TEXT NOT NULL,             -- g | d | m
  hint       TEXT NOT NULL,
  role       TEXT NOT NULL,             -- dev | admin
  code_h     TEXT,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL              -- master | first 16 chars of the admin's idh
);

-- WhatsApp access decided by an admin: reading only, only these groups (JSON list of group names). idh as in roles.
CREATE TABLE IF NOT EXISTS wa_access (
  idh        TEXT PRIMARY KEY,
  kind       TEXT NOT NULL,             -- g | d | m
  hint       TEXT NOT NULL,
  groups     TEXT NOT NULL,             -- JSON: ["הורי ט׳2", …]
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS router_trainer (    -- words approved by the owner after a night of the trainer (integrations/trainer)
  word   TEXT NOT NULL,                -- a word stem, or ~skeleton (as router_votes)
  intent TEXT NOT NULL,
  at     TEXT NOT NULL,
  PRIMARY KEY (word, intent)
);
CREATE TABLE IF NOT EXISTS trainer_keys (      -- the trainer's key, as a hash only (one at a time)
  hash       TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL             -- 'master' or the admin's hash (16 chars)
);

-- the trainer's results waiting for the owner's approval (made-up questions + single words only; 30 days)
CREATE TABLE IF NOT EXISTS trainer_pending (id TEXT PRIMARY KEY, kind TEXT NOT NULL, q TEXT NOT NULL, intent TEXT NOT NULL, keys TEXT NOT NULL,
  info TEXT NOT NULL, night TEXT NOT NULL, status TEXT NOT NULL, at TEXT NOT NULL, decided_at TEXT, decided_by TEXT);
-- the PC's trainer: its last state (numbers only) and start / stop commands from the phone (Aluma's admin page)
CREATE TABLE IF NOT EXISTS trainer_remote (k TEXT PRIMARY KEY, status TEXT NOT NULL, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trainer_cmd (id INTEGER PRIMARY KEY AUTOINCREMENT, cmd TEXT NOT NULL, until INTEGER, at TEXT NOT NULL, by TEXT NOT NULL, taken_at TEXT);
