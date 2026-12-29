-- 用户自定义头像（仅用于 Cloud 服务展示，与游戏数据获取无关）。
-- 头像二进制存 R2 `users/{userId}/avatar`（随账号前缀一起清理）；
-- 这里只记录更新时间，用于 `avatarUrl` 的缓存版本参数。
ALTER TABLE users ADD COLUMN avatar_updated_at TEXT;
