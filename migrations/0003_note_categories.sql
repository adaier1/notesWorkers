-- Migration number: 0003 	 2026-11-30T13:00:00.000Z
--
-- 一篇笔记可以归到多个分类（原来是 notes.category_id 单值）。
-- 关联表存全部命中分类，notes.category_id 继续保留为「主分类」（第一个勾选的），
-- 这样旧客户端 / skill 里按单分类读写的逻辑不会直接失效。

CREATE TABLE IF NOT EXISTS note_categories (
  note_id     TEXT NOT NULL,
  category_id TEXT NOT NULL,
  sort        INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  PRIMARY KEY (note_id, category_id)
);

CREATE INDEX IF NOT EXISTS idx_note_categories_cat ON note_categories(category_id);

-- 老数据回填：原来挂着的那个分类就是新表里的第一条
INSERT OR IGNORE INTO note_categories (note_id, category_id, sort, created_at)
SELECT id, category_id, 0, updated_at FROM notes
 WHERE category_id IS NOT NULL AND category_id <> '';
