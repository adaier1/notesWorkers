# MCP 工具文档 · v2.0

> 端点不变：`POST /mcp?key=<key>`（也支持 `Authorization: Bearer <key>`）。
> 协议不变：JSON-RPC 2.0，`protocolVersion` 沿用 `2025-06-18`，Streamable HTTP（非 SSE）。
> 密钥自 2.1 起支持多条（每条对应一台设备），旧单密钥地址自动迁移，无需改动。
> 原有 5 个工具的名称、参数、返回文本**一个字段都没改**，新工具只是追加。

## 1. 认证与调用

```bash
curl -s "https://<你的域名>/mcp?key=$MCP_KEY" \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

- key 存于 D1 `mcp_keys` 表（`id / name / key / created_at / last_used_at / last_used_ip`），每台设备一条，前端「设置 → Agent → MCP 服务」里可新建（带设备名）、复制、单独重置或删除；每次调用会记录最近使用时间。
- 未带 key、key 不对或对应密钥已被删除：HTTP 401 + `JSON-RPC error -32001`。
- 兼容：旧版 `app_settings.mcp_key` 由 `0006_mcp_keys.sql` 迁成一条名为「默认设备」的密钥；`GET /api/settings` 仍返回 `mcp_url / mcp_key`（取最新一条）。
- 工具内部错误返回 `{ isError: true, content: [{type:'text', text:'…'}] }`，不抛协议错误。

## 2. 工具清单（18）

### 原有（保持不变）

| 工具 | 参数 | 返回 |
|---|---|---|
| `create_note` | title, content, category, categories, tags, kind, status, pinned, source_url | 文本摘要（含 id、分类、标签数、字数） |
| `search_notes` | query, category, limit | 文本列表（标题 / id / 分类 / 更新 / 摘要） |
| `get_note` | id | Markdown 全文 |
| `update_note` | id + 任意字段 | 文本确认 |
| `list_categories` | — | 分类与标签清单（带计数） |

> 正文外部超链接（渲染层）：`[显示文字](https://...)`、`<https://...>` 以及直接写的裸网址 `https://...` / `www....`，阅读页与预览会自动渲染成可点击链接，统一 `target="_blank" rel="noopener noreferrer"` 在新窗口打开；仅放行 http(s) 与 mailto，`javascript:` / `data:` / `ftp:` 等保持纯文本。代码块与行内代码里的网址不解析；HTML `<a>` 会被转义为纯文本，应改用 Markdown 写法。旧笔记里已有的链接无需改写即自动生效。

### 新增（14）

| 工具 | 参数 | 说明 |
|---|---|---|
| `search_notes_advanced` | q, category, tag, type, status, pinned, from, to, time, has_links, sort, limit, cursor | 服务端全文搜索：中文按字、英文按词与前缀，标题优先；支持组合筛选与游标分页；默认不返回正文 |
| `list_notes` | category, tag, type, status, sort, limit, cursor | 不带关键词的列表（分页） |
| `list_tags` | — | 标签 / 分类及笔记数（含 id） |
| `manage_tags` | action(create/rename/delete), id, name, hue | 新建 / 改名 / 删除标签；改名后自动重建受影响笔记的搜索索引 |
| `manage_categories` | action, id, name, group | 新建 / 改名 / 删除分类；删除后笔记变未分类 |
| `link_notes` | source_id, target_id, relation_type, label | 按 ID 建立有向关联，幂等；类型见下 |
| `unlink_notes` | source_id, target_id, relation_type? | 删除关联（不传类型则全删） |
| `get_backlinks` | id | 谁引用了它（含类型、来源 wikilink/manual） |
| `get_related_notes` | id | 出边 + 入边 + 未解析引用 |
| `find_orphan_notes` | limit | 没有任何关联的笔记 |
| `find_broken_links` | limit | 正文写了 `[[标题]]` 但找不到目标 |
| `get_knowledge_stats` | — | 笔记/关联/孤立/失效/平均度/最常被引用/最活跃标签 |
| `find_duplicate_notes` | limit | 标题或原文链接重复的笔记 |

### 关联类型

| 值 | 含义 | 方向性 |
|---|---|---|
| `related` | 相关 | 无向（展示层两端都出现） |
| `references` | A 引用 B | 有向；B 侧显示为 `referenced_by` |
| `parent` / `child` | 上级主题 / 子主题 | 有向，互为反向 |
| `derived_from` | A 来源于 B | 有向 |
| `supplements` | A 补充 B | 有向 |

## 3. 返回示例

`search_notes_advanced`

```
找到 3 篇（后端 fts5，还有下一页）：

1. 全文搜索设计（id: 8f3c…）
   分类：技术 · 标签：#检索 · 更新：2026-12-06
   命中：结论 中文全文搜索必须先分词 ……

下一页游标：eyJzIjoxNC4wODAz…
```

`get_related_notes`

```
本文关联（1）：
- → FTS5 实验（id: 2b1d…）· 引用 · 正文链接

被关联（0）：没有被其他笔记关联。
```

`get_knowledge_stats`

```
笔记 120 篇（置顶 3，归档 4）
关联 88 条，已关联笔记 71 篇，孤立 49 篇，平均度 0.73
失效引用 2 条
分类 6 个，标签 12 个
最常被引用：
1. 本地推理选型总览（被引用 9 次）
最活跃标签：#检索(30) #SQLite(21)
```

## 4. Agent 使用建议

- 写入前先 `search_notes_advanced` 判重（支持中文、标签、分类组合），比 `search_notes` 更准。
- 新建笔记后如需挂关联：正文写 `[[标题]]`（保存时自动落库），或用 `link_notes` 明确指定 `relation_type`。
- 引用外部文章 / 文档 / 工具时，在正文写 `[显示文字](https://...)`（或裸网址），阅读页会自动变成新窗口打开的外链；原文来源仍放 `source_url`，别写 HTML `<a>`。
- 清理阶段：`find_orphan_notes` → 挑相关笔记 `link_notes`；`find_broken_links` → 改正文里的旧标题；`find_duplicate_notes` → 人工合并。

## 5. 与 Web API 的关系

所有工具都调用 `src/search.js` / `src/links.js` 里的同一套服务函数，与 `/api/*` 共用业务逻辑，不存在两套实现。

对应关系：

| MCP 工具 | 服务函数 / HTTP 接口 |
|---|---|
| `search_notes_advanced` / `list_notes` | `searchNotes()` / `GET /api/search` |
| `link_notes` / `unlink_notes` | `linkNotes()` / `unlinkNotes()` / `POST|DELETE /api/links` |
| `get_backlinks` / `get_related_notes` | `getNoteLinks()` / `GET /api/notes/:id/links` |
| `get_knowledge_stats` | `knowledgeStats()` / `GET /api/stats` |
| `find_orphan_notes` / `find_broken_links` / `find_duplicate_notes` | `GET /api/insights` |
