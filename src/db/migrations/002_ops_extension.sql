-- v1.3 operasyonel derinlik şeması: sezon arşivi, tercihler, takım hedefi ve
-- düzeltme talepleri. Mevcut tablolar korunur; yeni kolon eklenir.

CREATE TABLE IF NOT EXISTS seasons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  label TEXT NOT NULL,
  period_key TEXT NOT NULL,
  closed_by TEXT,
  created_at INTEGER NOT NULL,
  UNIQUE (guild_id, period_key, label)
);

CREATE TABLE IF NOT EXISTS leaderboard_archive (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  rank INTEGER NOT NULL,
  points INTEGER NOT NULL,
  breakdown TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_leaderboard_archive_season ON leaderboard_archive (season_id, rank);

CREATE TABLE IF NOT EXISTS member_preferences (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  inactivity_dm INTEGER NOT NULL DEFAULT 1,
  leave_reminders INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS team_goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  period_key TEXT NOT NULL,
  metric TEXT NOT NULL,
  target INTEGER NOT NULL,
  reward_points INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  completed_at INTEGER,
  UNIQUE (guild_id, period_key)
);

CREATE TABLE IF NOT EXISTS correction_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  ledger_id INTEGER NOT NULL REFERENCES xp_ledger(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewer_id TEXT,
  decided_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_correction_requests_status ON correction_requests (guild_id, status);

ALTER TABLE leave_requests ADD COLUMN reminder_sent_at INTEGER;
