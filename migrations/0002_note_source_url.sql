-- Migration number: 0002 	 2026-11-27T03:30:00.000Z
--
-- 笔记增加「原文链接」字段：存原始文章 / GitHub 仓库地址，详情页元信息里显示为可点击链接。
-- 用空串表示未填写（不用 NULL，避免前端判空分叉）。

ALTER TABLE notes ADD COLUMN source_url TEXT NOT NULL DEFAULT '';
