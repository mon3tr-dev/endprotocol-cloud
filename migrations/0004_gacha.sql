-- 云端抽卡记录索引：完整记录保存在 R2 users/{userId}/gacha/{roleKey}.json，
-- 这里只保存列表与统计元数据，供 Dashboard/客户端快速展示。
CREATE TABLE IF NOT EXISTS gacha_index (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_key TEXT NOT NULL,
  game TEXT NOT NULL CHECK (game IN ('endfield', 'arknights')),
  role_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  record_count INTEGER NOT NULL DEFAULT 0,
  weapon_record_count INTEGER NOT NULL DEFAULT 0,
  last_sync_time INTEGER,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL DEFAULT 'client',
  PRIMARY KEY (user_id, role_key)
);
CREATE INDEX IF NOT EXISTS idx_gacha_index_updated ON gacha_index(user_id, updated_at DESC);
