-- Migration number: 0005 	 2026-12-07T16:00:00.000Z
--
-- 2.1：关联类型改成可维护的数据（用户能自己加/删）
--
-- 原则：
--   1. note_links.relation_type 仍是文本 key，旧数据不用改；
--   2. 内置 6 种类型先播种进来（INSERT OR IGNORE），已有库重复跑不会覆盖改名；
--   3. reverse_key / reverse_label 只影响「被关联」时的展示，不存储反向行；
--   4. 'related' 是默认类型，后端兜底仍用它，界面上不允许删。

CREATE TABLE IF NOT EXISTS relation_types (
  key           TEXT PRIMARY KEY,
  label         TEXT NOT NULL,
  reverse_key   TEXT NOT NULL DEFAULT '',
  reverse_label TEXT NOT NULL DEFAULT '',
  builtin       INTEGER NOT NULL DEFAULT 0,
  sort          INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL
);

INSERT OR IGNORE INTO relation_types (key, label, reverse_key, reverse_label, builtin, sort, created_at) VALUES
  ('related',      '相关',     '',                 '相关',   1, 0, '2026-12-07T00:00:00.000Z'),
  ('references',   '引用',     'referenced_by',    '被引用', 1, 1, '2026-12-07T00:00:00.000Z'),
  ('parent',       '上级主题', 'child',            '子主题', 1, 2, '2026-12-07T00:00:00.000Z'),
  ('child',        '子主题',   'parent',           '上级主题', 1, 3, '2026-12-07T00:00:00.000Z'),
  ('derived_from', '来源于',   'derived',          '衍生出', 1, 4, '2026-12-07T00:00:00.000Z'),
  ('supplements',  '补充说明', 'supplemented_by',  '被补充', 1, 5, '2026-12-07T00:00:00.000Z');
