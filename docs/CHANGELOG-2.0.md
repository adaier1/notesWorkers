# 变更报告 · notesWorkers 2.0

分支：`feature/notesworkers-2.0-search-knowledge`（**未合并 main，未部署**）
基线：`main @ 5cdba2e`

---

## 1. 做了什么

| 模块 | 变更 |
|---|---|
| 全文搜索 | 新增服务端搜索（D1 FTS5）：CJK 逐字切分 + 字序短语、英文词/前缀、相关度排序、摘要片段、关键词高亮、6 类筛选组合、游标分页、限流；FTS 不可用时自动降级 LIKE |
| 笔记关联 | 新增 `note_links`（稳定 ID、有向、类型化）；`[[标题]]` 保存时解析落库；反链/出边/图谱/统计/孤立/失效/重复全在服务端；正文不改一个字符 |
| 前端 | 搜索走服务端（防抖、筛选条、高亮、加载更多）；列表改 lean 拉取、正文按需加载；右栏关联按类型分组 + 手动关联弹窗 + SVG 知识图谱 |
| MCP | 新增 14 个工具，旧 5 个原样保留 |
| 数据库 | `migrations/0004_search_and_links.sql`（4 表 + 3 索引，幂等） |
| 工程 | `npm test`（65 项端到端）、`npm run test:perf`（4 档性能）、`npm run reindex`（回填脚本） |
| 文档 | `docs/2.0-audit.md`、`docs/api-2.0.md`、`docs/mcp-2.0.md`、`docs/deploy-2.0.md`、`docs/test-report.md`、`docs/PERF.md` |

## 2. 新增文件

```
src/search.js                     全文搜索（分词、查询、索引维护、游标）
src/links.js                      关联（解析、同步、反链、图谱、统计、洞察）
migrations/0004_search_and_links.sql
scripts/reindex.mjs               回填脚本（可续跑）
tests/run.mjs                     端到端测试
tests/perf.mjs                    性能测试
docs/*.md、docs/perf.json
```

## 3. 修改文件

| 文件 | 改动要点 |
|---|---|
| `src/index.js` | 新增 9 个路由 + 5 个维护端点的处理函数；写入/删除/改名时同步 FTS 与 note_links；标签/分类改名后重建受影响笔记索引；标签双写 `note_tags`；新增 14 个 MCP 工具定义与实现；`bootstrap`/`notes` 支持 `lean`；搜索限流（可配 `SEARCH_RATE_LIMIT`） |
| `public/app.js` | 服务端搜索（`runSearch`/`renderSearchResults`/`searchCard`/`hl`）；lean 列表 + 按需取正文（`loadNote`/`currentNote`）；关联面板改用服务端 links；手动关联弹窗；知识图谱弹窗（SVG 逐层）；`getLinkIndex` 只保留标题索引 |
| `public/index.html` | 搜索筛选条容器、关联弹窗、图谱弹窗 |
| `public/styles.css` | 筛选条、高亮、骨架屏、关联类型标签、图谱样式（沿用现有 token） |
| `README.md` | 功能/数据结构/接口清单更新，指向 docs |
| `package.json` | 新增 `test` / `test:perf` / `reindex` 脚本 |

## 4. 兼容性

- **旧接口全部保留**：路径、参数、返回字段未变；`GET /api/notes/:id` 只多了 `links`（增量字段）。
- **旧 MCP 工具**：名称、参数、返回文本未改；新工具是追加。
- **`[[标题]]` 语法**：继续可用，渲染和跳转不变；关联落库是附加行为。
- **数据**：`notes.tags`（JSON）、`notes.category_id`、`note_categories` 全部保留并继续写入；新表只读不写旧字段。
- **回滚**：旧代码不读新表，直接回滚代码即可；不要删新表（删了下次上线还得重建）。

## 5. 已知取舍

1. **改名仍会改写正文**：`renameBacklinks` 的 `REPLACE(content, '[[旧]', '[[新]')` 是既有行为，保留（否则正文里的 `[[旧标题]]` 会变成失效引用）。现在即使改写失败，ID 关联也不会丢。
2. **搜索的 total 有成本**：1 万篇时约一半耗时花在 `COUNT(*)`；需要更快可传 `with_total=0`。
3. **FTS 回填需要调用一次接口**：SQL 迁移无法做 JS 分词，部署后跑 `npm run reindex`；回填前自动走 LIKE。
4. **分类/标签改名只重建受影响的笔记**（最多 200 篇/次）；更大的库建议改名后跑一次全量 reindex。
5. **图谱上限 80 节点**：避免一次渲染全库；超出提示「已达上限」。

## 6. 验证

| 项 | 结果 |
|---|---|
| `npm test` | 65 / 65 通过（独立 test-state） |
| `npm run test:perf` | 10 万篇以内四档跑通，1 万篇搜索 p50 81ms、列表 6.8ms（见 `docs/PERF.md`） |
| 真实 UI（CDP） | 搜索高亮/筛选、详情按需加载、关联面板、图谱、手动关联弹窗均正常，无控制台报错 |
| 兼容性 | 旧 bootstrap / 旧 MCP 工具 / 旧 `[[标题]]` 全部通过 |

## 6.1 上线记录（2026-12-06）

| 步骤 | 结果 |
|---|---|
| D1 备份 | `wrangler d1 export --remote` → 本地 `d1-before-2.0-2026-12-06.sql`（109 KB） |
| 迁移 | 仅 `0004` 待应用，执行成功（13 条语句）——**说明生产 D1 支持 FTS5** |
| 部署 | `wrangler deploy` → `https://notes-workers.adaierd45.workers.dev`（version `b025d004`） |
| 回填 | 17 篇 → `notes_fts` 17 行、`note_links` 6 条、`note_link_refs` 6 条、未解析 0 |
| 线上自检 | `/api/health` 200、`/api/search` 未登录 401、静态资源已更新；生产 FTS 直接验证 `vulkan` 3 命中、`"中 文"` 2 命中、`"推 理" AND cuda` 3 命中 |

**上线时发现并修掉的问题**：早期 agent 写的 3 篇笔记用的是旧式「（id `uuid`）」引用，服务端 `parseRefs`
原本只认 `[[id:uuid]]`，升级后这些关联会「消失」。已在 `src/links.js` 补上 `LEGACY_ID_REF_RE`，
并注意旧写法的 uuid 包在行内代码里——必须用「只去围栏、保留行内代码」的文本去扫（先去行内代码会把 uuid 一起删掉）。
补了对应测试，重新部署 + 重新回填后关联恢复正常。

## 7. 未做（需授权或后续）

- 生产部署与远程迁移（**未经授权不执行**）。
- 生产环境 FTS5 探测（需部署后才能验证，代码已做降级）。
- 前端自动化 UI 测试（目前 CDP 手工验证）。
- `skill/notes-mcp` 文档未同步新工具（技能包可后续补一节）。
