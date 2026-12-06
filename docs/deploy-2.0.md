# 部署 / 回滚 / 故障恢复 · v2.0

> 本文只是操作手册。**审计与开发阶段不执行任何生产部署或远程迁移**，需你明确授权后再按下面步骤操作。

## 1. 变更清单

| 类别 | 内容 |
|---|---|
| 数据库 | `migrations/0004_search_and_links.sql`（新增 4 张表 + 3 个索引，全部 `IF NOT EXISTS`） |
| 代码 | `src/search.js`、`src/links.js`（新增）；`src/index.js`（路由 / 保存钩子 / MCP）；`public/app.js`、`public/index.html`、`public/styles.css`（前端） |
| 接口 | 新增 9 个 `/api/*`（搜索、关联、图谱、统计、洞察、标签、维护），旧接口全部保留 |
| MCP | 新增 14 个工具，旧 5 个不变 |
| 文档 | `docs/` 下审计、API、MCP、测试、性能、变更报告 |

## 2. 部署前检查

1. 备份 D1（任选其一）：
   - `npx wrangler d1 export notes-db --remote --output backup-$(date +%Y%m%d).sql`
   - Cloudflare 控制台 → D1 → 该库 → Export
2. 确认 `node scripts/prepare-config.js` 通过（会校验 migration 目录与 `D1_DATABASE_ID`）。
3. 本地跑一遍测试：`npm test`（64 项，独立 test-state，不碰开发库）。

## 3. 上线顺序（必须按此顺序）

```bash
# 1) 先迁移（老代码 + 新表结构是兼容的，不会影响线上正在用的版本）
npm run db:migrate:remote        # = wrangler d1 migrations apply notes-db --remote

# 2) 再发代码
npm run deploy                   # prepare-config + migrate + wrangler deploy
```

> 现有 GitHub Actions（`.github/workflows/deploy.yml`）也是先迁移后发布，手动触发，可直接用。

## 4. 首次索引回填（关键步骤）

FTS 与 `note_links` 的内容需要应用侧分词/解析，**SQL 迁移无法回填**。上线后执行一次（幂等，可分页重复跑）：

```bash
# 方式 A：用脚本分页调用（推荐，失败可续跑）
node scripts/reindex.mjs --base https://<你的域名> --cookie "<登录后的 ns_session cookie>" --batch 200

# 方式 B：直接 curl
curl -X POST "https://<域名>/api/admin/reindex?what=all&offset=0&limit=200" -H "cookie: ns_session=…"
```

- 每次返回 `{ fts: { done, offset, total }, links: { done, resolved, unresolved }, fts_ready }`。
- `offset` 加到 `total` 为止；`fts_ready: true` 表示 FTS 行数已经覆盖全部笔记。
- **回填完成前搜索会自动走 LIKE 兜底**（`backend: "like"`），结果正确但排序略粗、速度略慢，不会报错。

## 5. 生产环境 FTS5 探测

D1 的 FTS5 在本机实测可用；生产环境是否启用无法在未授权部署前验证，因此做了运行时探测：

- `GET /api/search` 返回里的 `backend` 字段：`fts5` / `like` / `none`。
- 若生产不支持 FTS5：`notes_fts` 建表可能失败（迁移会报错）或查询报错 → 自动降级 LIKE，功能不受影响。
- 自检命令：

```bash
curl -s "https://<域名>/api/search?q=test&debug=1" -H "cookie: …" | jq '.backend'
```

若长期是 `like`，说明该环境没有 FTS5；此时仍可正常使用，但建议把 `notes_fts` 相关语句从迁移里拆出去（另发一个可选迁移）。

## 6. 限流配置

`SEARCH_RATE_LIMIT`（可选，默认 120 次/分钟/IP）：

```bash
npx wrangler secret put SEARCH_RATE_LIMIT   # 或 wrangler.jsonc 的 vars
```

## 7. 回滚

代码回滚与数据兼容性：

- 新表（`note_tags` / `note_links` / `note_link_refs` / `notes_fts`）**不影响旧代码**：旧代码完全不读它们。
- 旧字段（`notes.tags` JSON、`notes.category_id`、`note_categories`）在 v2.0 中继续双写，回滚后数据完整。

```bash
# 回滚代码到上一个版本
git revert <v2.0 的提交>   # 或 git checkout <上一个 tag>
npm run deploy
```

如果只想「关掉新功能」而不回滚代码：前端不调用 `/api/search` 即可（旧列表/详情逻辑仍在，但列表已改为 lean 模式，回滚代码才会恢复全量拉取）。

**不要**在回滚时删除新表——留着不影响旧版本，删了下次上线还要重建。

## 8. 故障恢复

| 现象 | 处理 |
|---|---|
| 搜索 429 | 触发限流，等 `Retry-After` 秒；或调高 `SEARCH_RATE_LIMIT` |
| 搜索结果明显缺 | 检查 `backend`；若 `like`，说明 FTS 未回填或不支持，跑第 4 步 |
| `POST /api/admin/reindex` 中途失败 | 从返回的 `offset` 继续，命令幂等 |
| 关联丢失（改名后） | 已有 ID 关联不受影响；正文 `[[旧标题]]` 会被 `renameBacklinks` 同步改写（原有行为） |
| 失效引用变多 | `GET /api/insights?kind=broken` 看清单，改正文或 `link_notes` 重建 |
| 数据库写满 / 迁移失败 | 用第 2 步的备份恢复；`0004` 全部 `IF NOT EXISTS`，可安全重跑 |

## 9. 上线后自检清单

- [ ] `GET /api/health` 200
- [ ] `GET /api/search?q=<中文词>` 返回 `backend: fts5`，有 `snippet` 与 `matched`
- [ ] 打开任意笔记，右侧「关联笔记」按类型分组显示
- [ ] 点击「知识图谱」，节点可点、可下钻
- [ ] MCP 客户端 `tools/list` 看到 19 个工具，旧 5 个调用返回与升级前一致
- [ ] `GET /api/stats` 的数字与库内实际数量一致
- [ ] 编辑一篇带 `[[标题]]` 的笔记并保存，重新打开关联仍在
