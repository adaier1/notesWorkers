-- Migration number: 0004 	 2026-12-06T13:00:00.000Z
--
-- 2.0：全文搜索索引 + 稳定 ID 的笔记关联
--
-- 原则：
--   1. 不删字段、不改旧表语义：notes.tags(JSON) / notes.category_id / note_categories 全部保留。
--   2. 新增表只为「查询」服务，旧代码与旧 MCP 客户端不受影响。
--   3. 全部语句幂等（IF NOT EXISTS / INSERT OR IGNORE），重复执行安全。
--   4. notes_fts 的正文必须先在 JS 里做「CJK 逐字加空格」再写入（实测 unicode61 不切中文），
--      SQL 迁移只建表，回填走 POST /api/admin/reindex 或 scripts/reindex.mjs（可分页重复跑）。

-- ---------------------------------------------------------------- 标签（规范化）
-- notes.tags 是 JSON 数组，删标签要全表 LIKE 扫。这里补一张关联表做索引查询。
-- 旧字段继续写，双写到本表；读取方可以任选其一。
CREATE TABLE IF NOT EXISTS note_tags (
  note_id    TEXT NOT NULL,
  tag_id     TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (note_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_note_tags_tag ON note_tags(tag_id);

-- 回填：json_each 拆开 notes.tags。非法 JSON / 空数组会被 json_valid 过滤掉。
INSERT OR IGNORE INTO note_tags (note_id, tag_id, created_at)
SELECT n.id, j.value, n.updated_at
  FROM notes n, json_each(n.tags) j
 WHERE json_valid(n.tags) AND j.value IS NOT NULL AND j.value <> '';

-- ---------------------------------------------------------- 笔记关联（稳定 ID）
-- 关键点：只存「一条」有向记录，反向关系在查询层反转得到，不重复存两行。
--   references   ：A 引用了 B（正文 [[B]] 解析出来的，origin=wikilink）
--   related      ：人工/Agent 标记双向相关（展示时两端都出现）
--   parent/child ：主题层级，child 是 parent 的下级
--   derived_from ：A 由 B 衍生（例如翻译、摘要）
--   supplements  ：A 是对 B 的补充
-- 说明：related 在展示层按无向处理；其余都按方向处理，反向通过 target_note_id 查询得到。
CREATE TABLE IF NOT EXISTS note_links (
  id             TEXT PRIMARY KEY,
  source_note_id TEXT NOT NULL,
  target_note_id TEXT NOT NULL,
  relation_type  TEXT NOT NULL DEFAULT 'related',
  origin         TEXT NOT NULL DEFAULT 'manual',  -- manual | wikilink
  label          TEXT NOT NULL DEFAULT '',        -- [[标题|显示文字]] 里的显示文字
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  CHECK (source_note_id <> target_note_id),
  UNIQUE (source_note_id, target_note_id, relation_type)
);

CREATE INDEX IF NOT EXISTS idx_note_links_source ON note_links(source_note_id, relation_type);
CREATE INDEX IF NOT EXISTS idx_note_links_target ON note_links(target_note_id, relation_type);

-- 正文里出现过、但当时没解析到目标笔记的引用（[[某个不存在的标题]]）。
-- 解析成功时 resolved_note_id 有值；目标被删除后这里会留下 resolved_note_id 指向已消失的行，
-- 失效链接检测 = resolved_note_id IS NULL OR 目标已不存在。
-- 正文本身永远不改，这里只是「扫描结果」。
CREATE TABLE IF NOT EXISTS note_link_refs (
  source_note_id  TEXT NOT NULL,
  raw_title       TEXT NOT NULL,
  resolved_note_id TEXT,
  updated_at      TEXT NOT NULL,
  PRIMARY KEY (source_note_id, raw_title)
);

CREATE INDEX IF NOT EXISTS idx_note_link_refs_target ON note_link_refs(resolved_note_id);

-- ---------------------------------------------------------------- 全文索引（FTS5）
-- 独立表（非 external content）：正文由应用侧预处理后写入，便于自定义分词。
--   title / body / tags / cats 都存「已经切好的索引文本」；
--   body_plain 存未切分的可读文本，只用来生成摘要片段（UNINDEXED，不占索引）。
CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
  note_id    UNINDEXED,
  title,
  body,
  tags,
  cats,
  body_plain UNINDEXED,
  tokenize = 'unicode61'
);

-- 名称唯一性：只加唯一索引会因历史重复数据失败，所以这里先建普通索引供查重使用。
-- 真正的唯一性由应用层「先查后建 + 并发下 UNIQUE 兜底」保证（见 src/index.js resolveTags）。
CREATE INDEX IF NOT EXISTS idx_tags_name ON tags(name);
CREATE INDEX IF NOT EXISTS idx_categories_name ON categories(name);
CREATE INDEX IF NOT EXISTS idx_notes_created ON notes(created_at DESC);
