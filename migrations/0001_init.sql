-- Migration number: 0001 	 2026-11-26T15:10:00.000Z
--
-- 私人笔记库 · 初始数据结构（由原 schema.sql 转换而来）
--
-- 应用迁移：
--   npm run db:migrate:local     # 本地
--   npm run db:migrate:remote    # 线上
--
-- 说明：语句全部带 IF NOT EXISTS，因此对「早期已手工执行过 schema.sql」的库
-- 也能安全执行一次，执行后 Wrangler 会把 0001 记录进 d1_migrations，此后不再重复跑。

CREATE TABLE IF NOT EXISTS nav_groups (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  kind       TEXT NOT NULL DEFAULT 'category', -- category | tag
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id         TEXT PRIMARY KEY,
  group_id   TEXT NOT NULL,
  name       TEXT NOT NULL,
  icon       TEXT NOT NULL DEFAULT 'folder',
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tags (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  hue        INTEGER NOT NULL DEFAULT 210,
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notes (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL DEFAULT '',
  content     TEXT NOT NULL DEFAULT '',
  excerpt     TEXT NOT NULL DEFAULT '',
  category_id TEXT,
  tags        TEXT NOT NULL DEFAULT '[]',   -- JSON 数组，存标签 id
  kind        TEXT NOT NULL DEFAULT 'doc',  -- doc | code | idea | todo | clip
  status      TEXT NOT NULL DEFAULT 'active', -- active | draft | archived
  pinned      INTEGER NOT NULL DEFAULT 0,
  word_count  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- 单用户凭据（只有一行，id 固定为 1）
CREATE TABLE IF NOT EXISTS auth (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  username   TEXT NOT NULL,
  salt       TEXT NOT NULL,
  hash       TEXT NOT NULL,
  iterations INTEGER NOT NULL DEFAULT 25000,
  updated_at TEXT NOT NULL
);

-- 通用键值配置（MCP 密钥等）
CREATE TABLE IF NOT EXISTS app_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notes_category ON notes(category_id);
CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_categories_group ON categories(group_id, sort);
