-- Supervisor Bot v1 başlangıç şeması.

CREATE TABLE IF NOT EXISTS members (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  rank_index INTEGER NOT NULL DEFAULT -1,
  last_xp_at INTEGER,
  promotion_hold_until INTEGER,
  staff_since INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS xp_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  category TEXT NOT NULL,
  reason TEXT,
  ref_key TEXT NOT NULL,
  actor_id TEXT,
  created_at INTEGER NOT NULL,
  seconds REAL,
  metadata TEXT,
  UNIQUE (guild_id, ref_key)
);
CREATE INDEX IF NOT EXISTS idx_xp_ledger_user_time ON xp_ledger (guild_id, user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_xp_ledger_cat_time ON xp_ledger (guild_id, category, created_at);

CREATE TABLE IF NOT EXISTS voice_segments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  channel_id TEXT NOT NULL,
  category_id TEXT,
  multiplier REAL NOT NULL DEFAULT 1,
  started_at INTEGER NOT NULL,
  last_tick_at INTEGER NOT NULL,
  eligible_seconds REAL NOT NULL DEFAULT 0,
  awarded_points INTEGER NOT NULL DEFAULT 0,
  awarded_seconds REAL NOT NULL DEFAULT 0,
  closed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_voice_segments_open ON voice_segments (guild_id, closed);

CREATE TABLE IF NOT EXISTS invite_joins (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  inviter_id TEXT,
  code TEXT,
  fake INTEGER NOT NULL DEFAULT 0,
  reward_awarded INTEGER NOT NULL DEFAULT 0,
  reward_revoked INTEGER NOT NULL DEFAULT 0,
  awarded_amount INTEGER NOT NULL DEFAULT 0,
  joined_at INTEGER NOT NULL,
  left_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_invite_joins_member ON invite_joins (guild_id, member_id);

CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  source TEXT NOT NULL,
  external_id TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (guild_id, source, external_id)
);
CREATE INDEX IF NOT EXISTS idx_registrations_staff ON registrations (guild_id, staff_id, created_at);

CREATE TABLE IF NOT EXISTS promotions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  rank_key TEXT NOT NULL,
  from_key TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  applied_at INTEGER,
  UNIQUE (guild_id, user_id, rank_key)
);

CREATE TABLE IF NOT EXISTS quest_completions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  period TEXT NOT NULL,
  period_key TEXT NOT NULL,
  template_key TEXT NOT NULL,
  reward_points INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (guild_id, user_id, period_key, template_key)
);

CREATE TABLE IF NOT EXISTS streaks (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  current INTEGER NOT NULL DEFAULT 0,
  best INTEGER NOT NULL DEFAULT 0,
  shields INTEGER NOT NULL DEFAULT 0,
  last_completed_date TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, user_id)
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  start_at INTEGER NOT NULL,
  end_at INTEGER NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  role_applied INTEGER NOT NULL DEFAULT 0,
  approver_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_leave_requests_status ON leave_requests (guild_id, status);

CREATE TABLE IF NOT EXISTS achievements_unlocked (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  achievement_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (guild_id, user_id, achievement_key)
);

CREATE TABLE IF NOT EXISTS weekly_winners (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  week_key TEXT NOT NULL,
  user_id TEXT NOT NULL,
  points INTEGER NOT NULL DEFAULT 0,
  registrations INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (guild_id, week_key)
);

CREATE TABLE IF NOT EXISTS xp_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  label TEXT NOT NULL,
  multiplier REAL NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  created_by TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_xp_events_active ON xp_events (guild_id, active);

CREATE TABLE IF NOT EXISTS radar_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  episode_start INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (guild_id, user_id, stage, episode_start)
);

CREATE TABLE IF NOT EXISTS scheduler_runs (
  run_key TEXT PRIMARY KEY,
  ran_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS guild_settings (
  guild_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id, key)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  type TEXT NOT NULL,
  actor_id TEXT,
  target_id TEXT,
  details TEXT,
  created_at INTEGER NOT NULL
);

-- Harici kayıt botlarının yazabileceği ortak staging tablosu.
-- Supervisor bu satırları işler, kayıt puanı verir ve processed=1 yapar.
CREATE TABLE IF NOT EXISTS external_registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL,
  staff_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  external_id TEXT NOT NULL,
  processed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  UNIQUE (guild_id, external_id)
);
