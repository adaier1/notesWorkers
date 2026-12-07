# API 文档 · v2.0（搜索 / 关联）

> 基础路径 `/api`，全部接口需要登录 Cookie（`ns_session`），未登录返回 `401 {"error":"unauthorized"}`。
> 旧接口一个都没删、没改路径；下面标「新增」的才是 v2.0 加的。新增字段都是「增量」，旧客户端忽略即可。

## 1. 兼容性总览

| 旧接口 | 状态 |
|---|---|
| `POST /login` `POST /logout` `GET /me` `GET/POST /settings` `POST /settings/mcp-key` | 不变 |
| `GET /bootstrap` | 不变；新增可选 `?lean=1` |
| `GET /notes` `POST /notes` `GET /notes/:id` `PATCH /notes/:id` `DELETE /notes/:id` | 不变；`GET /notes/:id` 多了 `links` 字段，列表支持 `?lean=1` |
| `POST/PATCH/DELETE /categories` `/groups` `/tags` `POST /nav/reorder` `POST /nav/reset` | 不变 |

## 2. 搜索 `GET /api/search`（新增）

### 查询参数

| 参数 | 说明 |
|---|---|
| `q` | 关键词。支持中英文混排；`"短语"` 用英文双引号；英文自动按前缀匹配；CJK 按字序列短语匹配 |
| `category` | 分类，可传 id 或名字，多个用逗号分隔（`category=Docker,Win`） |
| `tag` | 标签，同上 |
| `type` | 类型，逗号分隔：`doc,code,idea,todo,clip` |
| `status` | 状态：`active,draft,archived` |
| `pinned` | `1` / `0` |
| `has_links` | `1` 只看有关联的笔记，`0` 只看孤立的 |
| `from` / `to` | 时间范围（ISO 字符串），默认作用在 `updated_at` |
| `time` | `updated`（默认）/ `created`，决定 `from/to` 作用字段 |
| `sort` | `relevance`（有 q 时默认）/ `updated` / `created` |
| `cursor` | 上一页返回的 `nextCursor`，不传即第一页 |
| `limit` | 每页条数，默认 20，最大 50 |
| `with_total` | `0` 不计算总数（省一次 count） |

### 响应

```json
{
  "results": [
    {
      "id": "uuid",
      "title": "全文搜索设计",
      "excerpt": "……",
      "snippet": "结论 中文全文搜索必须先分词 ……",
      "kind": "doc",
      "status": "active",
      "pinned": 0,
      "word_count": 54,
      "created_at": "2026-12-06T…",
      "updated_at": "2026-12-06T…",
      "score": 14.08,
      "matched": ["搜索"],
      "tags": [{ "id": "…", "name": "检索", "hue": 200 }],
      "categories": [{ "id": "…", "name": "技术" }]
    }
  ],
  "total": 2,
  "nextCursor": "eyJzIjoxNC4wOC…",
  "hasMore": false,
  "backend": "fts5",
  "sort": "relevance",
  "terms": ["搜索"],
  "query": { "q": "搜索", "categories": [], "tags": [], "kind": [], "status": [] }
}
```

- `backend`：`fts5` = 走了 FTS5；`like` = 降级兜底（FTS 不可用或表达式风险）；`none` = 无关键词的列表模式。
- `score`：越大越相关（bm25 取负 + 标题精确 100 / 标题包含 12）。
- `snippet` 是纯文本片段（未转义），前端自行转义后高亮 `terms`。
- **不返回 `content`**，避免列表搜索把正文全传回前端。

### 排序规则

1. `sort=relevance`：`score desc, updated_at desc, id asc`（稳定）
2. `sort=updated`：`updated_at desc, id asc`
3. `sort=created`：`created_at desc, id asc`

游标编码了排序键 + `id`，因此翻页不重不漏（改动数据后可能跳过/重复属预期）。

### 错误

| 状态 | 场景 |
|---|---|
| 401 | 未登录 |
| 429 | 触发限流（默认 120 次/分钟/IP，可用环境变量 `SEARCH_RATE_LIMIT` 调整），带 `Retry-After` |

## 3. 关联 `GET /api/notes/:id/links`（新增）

```json
{
  "out": [
    { "note_id": "…", "note": { "id": "…", "title": "…", "excerpt": "…", "category_names": ["技术"], "updated_at": "…" },
      "relation": "references", "relation_label": "引用", "origin": "wikilink", "direction": "out" }
  ],
  "back": [
    { "note_id": "…", "relation": "references", "reverse_relation": "referenced_by", "reverse_label": "被引用",
      "origin": "wikilink", "direction": "in", "note": { … } }
  ],
  "broken": [{ "raw_title": "不存在的标题", "resolved_note_id": null }],
  "counts": { "out": 1, "back": 0, "broken": 0 }
}
```

- `related` 展示层按无向；`references / parent / child / derived_from / supplements` 按方向，反查时给出 `reverse_*`。
- `origin`：`wikilink`（正文 `[[标题]]` 解析出来）或 `manual`（手动 / MCP 建立）。

## 4. 建立 / 删除关联

`POST /api/links`

```json
{ "source": "笔记A id", "target": "笔记B id", "relation": "related", "label": "" }
```

- `relation` 取 `relation_types` 表里的 key（内置：`related | references | parent | child | derived_from | supplements`），默认 `related`。
- 也接受 `source_note_id / target_note_id / relation_type`。
- 幂等：同一 `(source,target,relation)` 重复调用只更新 `label`。
- 400：`missing_ids` / `self_link` / `source_not_found` / `target_not_found`。

`DELETE /api/links?source=…&target=…&relation=…`

- `relation` 可省略（删两者之间所有类型）。
- 返回 `{ ok: true, removed: n }`。

## 4.1 关联类型 `GET|POST|DELETE /api/relation-types`（新增，2.1）

类型存在 `relation_types` 表（见 `migrations/0005`），前端「管理」按钮直接调它。

```json
// GET  → { types: [{ key, label, reverse_key, reverse_label, builtin, sort, used }] }
// POST { "label": "对比", "reverse_label": "被对比" } → 201 { type: {...} }
// DELETE /api/relation-types/t_2f276583 → { ok: true, key }
```

- `used`：还有多少条 `note_links` 在用它。
- `reverse_label`：被关联时显示的名字，留空则与 `label` 同名。
- 400：`label_required` / `duplicate_label`；`related` 是默认类型，删它会返回 `protected`；
  类型仍被关联使用时返回 `in_use` 和 `count`，需先把那些关联改成别的类型。

## 5. 图谱 `GET /api/graph?id=&depth=&limit=`（新增）

`depth` 1–2（默认 1），`limit` 节点上限（默认 40，最大 80）。

```json
{
  "root": "中心笔记 id",
  "nodes": [{ "id": "…", "title": "…", "kind": "doc", "depth": 0, "degree": 2 }],
  "edges": [{ "id": "…", "source": "…", "target": "…", "relation": "references", "origin": "wikilink" }],
  "truncated": false,
  "degree": { "in": 0, "out": 1 }
}
```

节点按需展开：前端点某个节点后再请求以它为 `id` 的图谱即可，不一次渲染全库。

## 6. 统计 `GET /api/stats`（新增）

```json
{
  "notes": 120, "links": 88, "tags": 12, "categories": 6,
  "pinned": 3, "archived": 4,
  "linked_notes": 71, "orphan_notes": 49, "broken_refs": 2,
  "avg_degree": 0.73,
  "top_referenced": [{ "id": "…", "title": "…", "c": 9 }],
  "top_tags": [{ "id": "…", "name": "…", "c": 30 }]
}
```

## 7. 洞察 `GET /api/insights?kind=orphans|broken|duplicates|all&limit=`（新增）

- `orphans`：没有任何出入边的笔记。
- `broken`：`note_link_refs` 里解析不到目标（或目标已删除）的引用。
- `duplicates`：标题（忽略大小写/空白）或原文链接重复的笔记。

## 8. 标签目录 `GET /api/tags`（新增）

返回 `{ tags: [{id,name,hue,sort,note_count}], categories: [{id,group_id,name,icon,sort,note_count}] }`，供筛选器与 MCP 使用。

## 9. 维护

| 接口 | 说明 |
|---|---|
| `POST /api/admin/reindex?what=fts\|links\|all&offset=0&limit=200` | 重建 FTS / 关联索引，可分页重复跑（幂等）。返回 `{ fts: {...}, links: {...}, fts_ready: true }` |
| `POST /api/admin/links?offset=&limit=` | 只重建正文 `[[标题]]` → `note_links` |
| `POST /api/admin/dedupe` | 清理重复关联与指向已删除笔记的悬挂行 |

## 10. 列表接口的 `lean`

`GET /api/bootstrap?lean=1` 与 `GET /api/notes?lean=1` 不返回 `content`，只给卡片字段（标题、摘要、分类、标签、字数、时间）。
本站前端用 lean 模式，打开详情时再 `GET /api/notes/:id` 取正文与关联。默认行为（不带 `lean`）完全不变。
