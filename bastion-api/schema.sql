-- BASTION Phase B — fireteam presence only. Never store kcal / macros / weight.

CREATE TABLE IF NOT EXISTS users (
  tg_id INTEGER PRIMARY KEY,
  display_name TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL DEFAULT '',
  last_seen_day TEXT,           -- local calendar YYYY-MM-DD from client
  logged_today INTEGER NOT NULL DEFAULT 0,
  day_closed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fireteams (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  fireteam_id TEXT NOT NULL,
  tg_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',  -- owner | member
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (fireteam_id, tg_id),
  FOREIGN KEY (fireteam_id) REFERENCES fireteams(id) ON DELETE CASCADE,
  FOREIGN KEY (tg_id) REFERENCES users(tg_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_memberships_tg ON memberships(tg_id);

CREATE TABLE IF NOT EXISTS invites (
  token TEXT PRIMARY KEY,
  fireteam_id TEXT NOT NULL,
  created_by INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (fireteam_id) REFERENCES fireteams(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_invites_team ON invites(fireteam_id);
