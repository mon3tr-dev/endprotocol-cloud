PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  password_iterations INTEGER NOT NULL,
  cloud_enabled INTEGER NOT NULL DEFAULT 1,
  consent_granted INTEGER NOT NULL DEFAULT 0,
  consent_version TEXT,
  consent_granted_at TEXT,
  consent_revoked_at TEXT,
  data_revision INTEGER NOT NULL DEFAULT 0,
  data_uploaded_at TEXT,
  account_count INTEGER NOT NULL DEFAULT 0,
  role_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_used_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS role_index (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_key TEXT NOT NULL,
  role_id TEXT NOT NULL,
  account_user_id TEXT NOT NULL,
  game TEXT NOT NULL CHECK (game IN ('endfield', 'arknights')),
  server_id TEXT NOT NULL,
  nickname TEXT,
  level INTEGER,
  cloud_sign INTEGER NOT NULL DEFAULT 1,
  last_status TEXT CHECK (last_status IN ('success', 'already_signed', 'failed')),
  last_run_id TEXT,
  last_run_date TEXT,
  last_checked_at TEXT,
  last_code INTEGER,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, role_key)
);
CREATE INDEX IF NOT EXISTS idx_role_index_schedule ON role_index(user_id, cloud_sign);
CREATE INDEX IF NOT EXISTS idx_role_index_status ON role_index(user_id, last_status, last_run_date);
CREATE INDEX IF NOT EXISTS idx_role_index_role ON role_index(user_id, role_id);

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('manual', 'schedule', 'retry')),
  run_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed', 'skipped')),
  trigger TEXT,
  total INTEGER NOT NULL DEFAULT 0,
  succeeded INTEGER NOT NULL DEFAULT 0,
  already_signed INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  r2_key TEXT NOT NULL,
  error TEXT
);
CREATE INDEX IF NOT EXISTS idx_runs_user_started ON runs(user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_runs_user_date ON runs(user_id, run_date);
CREATE UNIQUE INDEX IF NOT EXISTS idx_runs_scheduled_unique
  ON runs(user_id, run_date, kind) WHERE kind IN ('schedule', 'retry');

CREATE TABLE IF NOT EXISTS run_items (
  run_id TEXT NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role_key TEXT NOT NULL,
  role_id TEXT NOT NULL,
  game TEXT NOT NULL,
  account_user_id TEXT NOT NULL,
  nickname TEXT,
  status TEXT NOT NULL CHECK (status IN ('success', 'already_signed', 'failed')),
  code INTEGER,
  message TEXT,
  duration_ms INTEGER,
  finished_at TEXT NOT NULL,
  PRIMARY KEY (run_id, role_key)
);
CREATE INDEX IF NOT EXISTS idx_run_items_user ON run_items(user_id, role_id);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT,
  action TEXT NOT NULL,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_user_time ON audit_log(user_id, created_at DESC);
