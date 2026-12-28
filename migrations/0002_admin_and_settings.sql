-- 管理员与站点设置（封禁、注册开关）
ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN banned_at TEXT;
ALTER TABLE users ADD COLUMN ban_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_users_banned ON users(banned_at);

CREATE TABLE IF NOT EXISTS site_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO site_settings (key, value, updated_at)
VALUES ('registration_enabled', '1', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
