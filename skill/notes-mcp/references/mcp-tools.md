# MCP 接口与能力边界

这份文档以 `src/index.js` / `src/search.js` / `src/links.js` 的实际实现为准，不是设计意图。参数限制、搜索范围、返回值都按代码写，踩坑点标了 ⚠️。

> 2.0 起共 **18 个工具**：原有 5 个（`create_note` `search_notes` `get_note` `update_note` `list_categories`）
> 名字、参数、返回文本**一字未改**；新增 13 个（搜索、关联、统计、维护）。
> 2.2 又加 4 个备份工具（`get_backup_config` `configure_webdav_backup` `run_backup_now` `prune_backups`），
> 现在共 **22 个**。老客户端只认原来 5 个也能继续用，只是拿不到新能力。

## 端点与鉴权

```
https://<你的域名>/mcp?key=<密钥>
```

- 密钥在笔记应用「设置 → Agent」查看 / 复制 / 重新生成。
- 也支持 `Authorization: Bearer <key>`，此时 URL 可以不带 `key`。
- 协议：MCP Streamable HTTP，JSON-RPC 2.0，返回 `application/json`，**不开 SSE 长连接**。
- 方法：`POST` 调用，`DELETE` 结束会话（204），`OPTIONS` 预检（204）。`GET` 返回 405。
- 通知（无 `id`）返回 202 空 body。

密钥错误 HTTP 401：

```json
{"jsonrpc":"2.0","id":null,"error":{"code":-32001,"message":"未授权：key 不正确或已重置"}}
```

## 协议方法

| 方法 | 说明 |
| --- | --- |
| `initialize` | 握手，回 `protocolVersion`、`capabilities.tools`、`serverInfo`（name `notes-workers`），以及一段 `instructions` |
| `ping` | 存活检查，返回 `{}` |
| `tools/list` | 全部工具定义（22 个） |
| `tools/call` | 调用工具 |
| `prompts/list` / `resources/list` | 都返回空数组 |

## 原有五个工具

### create_note

| 参数 | 类型 | 必填 | 实际行为 |
| --- | --- | --- | --- |
| `title` | string | 是 | 去掉首尾空白后必须非空，**截断到 200 字符** |
| `content` | string | 是 | 去空白后必须非空；**Markdown 正文，会 trim 首尾**。站内关联写 `[[标题]]`；外部超链接写 `[显示文字](https://...)`、`<https://...>` 或裸网址 `https://...` / `www....`，阅读页渲染成可点击的新窗口外链（仅 http(s) / mailto）；代码块 / 行内代码里的网址不解析，HTML `<a>` 会被转义为纯文本 |
| `category` | string | 否 | 按名字忽略大小写匹配，找不到**自动创建**；名字截断 40 字符；新分类挂到第一个 category 分组下（MCP 不能指定分组）。**省略 = 落在侧栏虚拟的「未分类」（`category_id` 为 null）；⚠️ 传字符串 `未分类` 会新建一个同名真实分类，不会进那个虚拟入口** |
| `categories` | string[] | 否 | 一次挂多个分类（一篇笔记可属多个分类），**最多 12 个**，去重；与 `category` 同时传会合并。不存在的名字同样自动创建 |
| `tags` | string[] | 否 | 每个名字去掉开头的 `#`、截断 30 字符；**最多取前 12 个**；不存在自动创建；大小写不敏感去重 |
| `kind` | enum | 否 | `doc`(默认) / `code` / `idea` / `todo` / `clip`。⚠️ 不传会变成 `doc` |
| `status` | enum | 否 | `active`(默认) / `draft` / `archived` |
| `pinned` | boolean | 否 | 置顶 |
| `source_url` | string | 否 | ⚠️ 只接受 `http(s)`；裸域名自动补 `https://`；其它协议（`javascript:`、`file:`）**静默丢弃**；截断 500 字符。单独存进「原文」字段，正文别重复贴 |

2.0 起写入时服务端会**自动做两件事**，不需要额外调用：
1. 把正文里的 `[[标题]]` / `[[标题|文字]]` / `[[id:uuid]]` / 旧式「（id `uuid`）」解析成 `note_links`（按笔记 ID 存，改标题不丢）；
2. 重建这篇笔记的全文索引（标题 / 正文 / 标签 / 分类名都进索引）。

> 正文外部链接不做服务端改写，是**阅读页 / 预览渲染时**识别的：`[文字](https://...)`、`<https://...>`、裸网址 `https://...` / `www....` 统一输出 `<a target="_blank" rel="noopener noreferrer">`，点击在新窗口打开；仅放行 http(s) 与 mailto，`javascript:` / `data:` / `ftp:` 等保持纯文本。代码块与行内代码里的网址不会被链接化；旧笔记里已有的裸网址也会自动生效。

返回示例：

```
已写入笔记《microsoft/markitdown —— 把文档转成 Markdown 的 Python 工具》
id：07a7d9b6-…
分类：未分类
标签：3 个
原文：https://github.com/microsoft/markitdown
字数：139
```

> 写入后**必须**看到第一行「已写入笔记」和 `id：`。没有 = 失败。

### search_notes

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `query` | string | `LIKE %query%`，只匹配 **title 和 content** 两个字段 |
| `category` | string | 限定分类名（忽略大小写）；笔记挂在多个分类下时命中任意一个即可 |
| `categories` | string[] | 同上，可一次限定多个分类名（OR 关系）。⚠️ inputSchema 里没声明这个字段，但服务端认（`toolSearchNotes` 会合并 `category` 与 `categories`） |
| `limit` | number | 默认 10，夹在 1–50 |

返回「找到 N 篇」+ 每篇的序号、标题、id、分类、更新日期、摘要（正文前 180 字）。

⚠️ 保留的老限制（**新写的东西优先用 `search_notes_advanced`**）：

1. **不搜 `source_url`**、**不搜标签名**、**不能按 `status` / `kind` 过滤**，归档的也会出现。
2. 中文可用（子串匹配），但没有相关度、没有高亮、没有分页。
3. `query` 留空 = 按更新时间倒序返回最近 N 篇。要列整库用 `list_notes` 翻页，别用这个凑。

### get_note

| 参数 | 必填 |
| --- | --- |
| `id` | 是 |

返回结构（正文前有一段元信息头，不要把它当成正文的一部分回写）：

```
# 标题

分类：开源项目 · 类型：clip · 状态：active
原文：https://github.com/...
更新：2026-11-27T03:12:00.000Z

---

## 简介
...
```

id 不存在时 `isError: true`，文本「没有找到 id 为 xxx 的笔记」。

### update_note

只传要改的字段，其余保持原值。

| 参数 | 说明 |
| --- | --- |
| `id` | 必填 |
| `title` | 截断 200 字符 |
| `content` | ⚠️ **整篇替换**。追加内容必须先 `get_note`，合并后传完整正文。外部超链接同样用 Markdown 写法（`[文字](https://...)` / 裸网址），渲染时自动新窗口打开 |
| `category` | 按名字解析，不存在会新建；传空串 = 移回「未分类」 |
| `categories` | 分类名数组，**整体替换**该笔记的全部分类（可多个）；不传 = 保持原值 |
| `tags` | ⚠️ **整体替换**，不是追加。保留旧标签就把旧的一起传 |
| `kind` / `status` / `pinned` | 枚举 / 布尔 |
| `source_url` | 传空字符串 `""` 表示清空 |

返回「已更新笔记《标题》」。**不返回正文**，改完想核验要再 `get_note`。

更新正文后服务端同样会重解析 `[[ ]]` 并重建索引；正文里删掉的链接，对应的 `references` 关联也会一并消失（`note_link_refs` 同步）。

⚠️ 常见事故：只传新写的 `content` → 旧内容全部丢失。这是这个工具唯一的严重风险，SKILL.md 已把它列为铁律。

### list_categories

无参数。返回分类（带篇数）和标签（只列名字）：

```
分类：
- 开源项目（12 篇）
- 技术笔记（8 篇）

标签：#GitHub #Python #Docker
```

- 篇数统计**包含归档笔记**。
- 想要「标签 + 数量 + id」用 `list_tags`。

## 新增 13 个工具

### 搜索

#### search_notes_advanced

服务端全文搜索（D1 FTS5）。中文按「逐字切分 + 字序短语」，英文按词并支持前缀，中英混排可用；结果带相关度、命中片段、命中词。

| 参数 | 说明 |
| --- | --- |
| `q` | 关键词。支持中英文混排；短语用英文双引号包裹；**留空 = 只按筛选条件列笔记** |
| `category` / `tag` | 分类名或 id，多个用英文逗号分隔 |
| `type` | `doc,code,idea,todo,clip` 逗号分隔 |
| `status` | `active,draft,archived` 逗号分隔 |
| `pinned` | `true` 只看置顶；`false` 只看非置顶；不传 = 不限 |
| `from` / `to` | 时间范围（ISO 字符串） |
| `time` | `updated`（默认）/ `created`，决定 from/to 作用字段 |
| `has_links` | `true` 只看有关联的笔记；`false` 只看孤立的 |
| `sort` | `relevance`（有 q 时默认）/ `updated` / `created` |
| `limit` | 默认 10，**最大 50** |
| `cursor` | 上一页返回的「下一页游标」原样传回来 |

返回纯文本：

```
找到 3 篇（后端 fts5，还有下一页）：

1. 全文搜索设计（id: 8f3c…）
   分类：技术 · 标签：#检索 · 更新：2026-12-06
   命中：结论 中文全文搜索必须先分词 ……

下一页游标：eyJzIjoxNC4wODAz…
```

- `后端 fts5` = 走了全文索引；`like` = 服务器降级兜底（结果仍正确，排序略粗）。
- 不返回正文，要全文得 `get_note`。
- ⚠️ 游标是**编码过的排序键**，不要自己拼、不要跨查询复用；换关键词/筛选后必须从第一页重来。

#### list_notes

`search_notes_advanced` 去掉 `q`，专门用来「列」：`category` / `tag` / `type` / `status` / `sort`(updated|created) / `limit` / `cursor`。

⚠️ 两个细节：

- `limit` 实际默认 **10**（`searchOptsFromArgs` 统一兜底），schema 描述里写的「默认 20」不准；上限都是 50。
- **没有 `from` / `to`**，想按时间圈范围只能走 `search_notes_advanced` 的 `from` / `to` + `time`。

#### list_tags

无参数。返回所有标签（id / 名字 / 色相 / 笔记数）和所有分类（id / 名字 / 笔记数）：

```
标签：
- #检索（3 篇，id: e7969c78-…）
...

分类：
- 技术（9 篇，id: 138ea67a-…）
```

改名 / 删除标签或分类之前，先用它拿 id。

### 关联

#### link_notes

| 参数 | 说明 |
| --- | --- |
| `source_id` | 来源笔记 id（必填） |
| `target_id` | 目标笔记 id（必填） |
| `relation_type` | `related`(默认) / `references` / `parent` / `child` / `derived_from` / `supplements` |
| `label` | 可选说明，≤200 字符 |

- 按 **ID** 建关系，改标题不会丢；正文不需要动。
- 幂等：同一对笔记、同一类型重复调用只更新 `label`，不会产生重复记录。
- 拦截：`source_id === target_id` → 报「不能关联到自己」；任一 id 不存在 → 报「没有找到来源笔记 …」/「没有找到目标笔记 …」（服务端错误码分别是 `self_link` / `source_not_found` / `target_not_found`，返回给模型的是一句中文，`isError: true`）。
- ⚠️ `relation_type` 传了不存在的值**不会报错**，会**静默降级成 `related`**。写完想确认，用 `get_related_notes` 看回来的类型对不对。
- ⚠️ 正文 `[[ ]]` 落的是 `references` 类型，和 `link_notes` 是两条并行的路。同一对笔记既在正文写 `[[ ]]`、又用 `link_notes` 标别的类型，就是两条记录，阅读页会出现两张指向同一篇的卡片 —— 二选一。
- 方向语义见 `linking.md`；`related` 在展示层按无向处理。

#### unlink_notes

`source_id` + `target_id` 必填，`relation_type` 可选（不传 = 删两者之间所有类型）。返回「已删除关联（N 条）」。

> ⚠️ 它删的是 `note_links` 里的记录。如果关系是正文里的 `[[标题]]` 来的，**下次保存这篇笔记又会被解析回来**。要彻底断开，得同时把正文里那句 `[[ ]]` 去掉。

#### get_backlinks

`id` 必填。谁引用了这篇（入边）：

```
被 2 篇笔记引用：
- ← 全文搜索设计（id: 8f3c…）· 引用 · 正文链接
- ← 笔记关联方案（id: 6b06…）· 相关
```

#### get_related_notes

`id` 必填。出边 + 入边 + 未解析引用一次给全：

```
本文关联（1）：
- → FTS5 实验（id: 2b1d…）· 引用 · 正文链接

被关联（2）：…

未解析引用（1）：「某个不存在的标题」
```

### 统计

#### get_knowledge_stats

无参数。返回笔记数（含置顶 / 归档）、关联数、已关联笔记数、孤立笔记数、平均度、失效引用数、分类数、标签数、最常被引用的 5 篇、最活跃的 5 个标签。

#### find_orphan_notes

`limit` 默认 20（≤200）。列出既没有出边也没有入边的笔记。

#### find_broken_links

`limit` 默认 20（≤200）。列出正文里写了 `[[标题]]`（或旧式「（id `uuid`）」）但解析不到目标的引用，带来源笔记标题。

#### find_duplicate_notes

`limit` 默认 20（≤200）。按标题（忽略大小写/首尾空白）或 `source_url` 找疑似重复。

### 维护

#### manage_tags

`action`：`create` / `rename` / `delete`；`create` / `rename` 需要 `name`（可带 `#`），`rename` / `delete` 需要 `id`；可选 `hue`。

- 改名后会自动重建受影响笔记的搜索索引（标签名进了索引）。
- 删除只摘标签本身，不删笔记。

#### manage_categories

`action`：`create` / `rename` / `delete`；`create` / `rename` 需要 `name`，可选 `group`（分组名）；`rename` / `delete` 需要 `id`。

- 删除分类**不删笔记**，里面的笔记变成「未分类」。
- 改名会重建受影响笔记的索引。

## 备份与 WebDAV 自动备份（4 个工具）

2.2 起新增。整库的**导出 / 导入只在网页「设置 → 备份」里做**（导入是覆盖式且不可撤销，属于高危操作，刻意没开放成工具）；MCP 这边只负责 **WebDAV 自动备份** 的配置与执行。

### get_backup_config

只读，无参数。返回一段文本：是否开启、地址、认证方式（`账号密码（Basic）` 或 `令牌登录（Bearer）`）、账号或令牌「已保存 / 未设置」、目录、频率与执行时间（带 `UTC+08:00` 这类偏移）、保留天数、最近一次备份的时间 / 结果 / 文件名 / 体积。密码和令牌永远不回明文，这是设计如此。

### configure_webdav_backup

| 参数 | 说明 |
| --- | --- |
| `url` | WebDAV 根地址，如 `https://dav.jianguoyun.com/dav/`（坚果云、Nextcloud、群晖都行） |
| `username` / `password` | 账号与应用密码；`password` 不传 = 沿用已保存的密码 |
| `token` | WebDAV 令牌（OpenList 管理员 Token）；`token` 不传 = 沿用已保存的令牌 |
| `auth_mode` | `password`（账号密码，Basic）/ `token`（令牌，Bearer，OpenList 可用）；不传 = 沿用当前设置 |
| `dir` | 备份目录，相对地址，默认 `notes`；不存在会逐级 `MKCOL` 创建 |
| `frequency` | `daily` / `weekly` |
| `hour` | 0–23，按 `tz_offset` 的时区算，默认 3 点 |
| `weekday` | 每周模式：0=周日 … 6=周六，默认 1（周一） |
| `keep_days` | 旧备份保留天数，`0` = 永久，默认 30 |
| `tz_offset` | 相对 UTC 的分钟数，中国是 `480`，默认 480 |
| `enabled` | 是否开启自动备份，不传 = 沿用当前状态 |
| `verify` | 不传时：只要给了 `url`、`password` 或 `token` 就先验证 |

**只传要改的字段**，其余保持不变（例如只调 `hour` 不会把地址和密码清掉）。`verify` 会先上传一个测试文件、成功后立刻删掉，**验证不过不会写库**，返回 `isError: true` + 原因（地址端口不对、账号密码错都会被拦下）。

返回文本 = 完整配置摘要 +（验证过的话）`连接测试：通过`。

⚠️ 密码以明文存在用户自己的 D1 `app_settings` 里，工具读不到也回不出明文。配置时提醒用户用网盘的**应用专用密码**，随时可吊销。

⚠️ OpenList 令牌等价于管理员权限：OpenList 的 WebDAV 认证在 Basic 失败后会回退检查 `Authorization: Bearer <令牌>`，命中即以 admin 身份放行，所以令牌登录**不需要账号密码**。但仍受该账号自身的「WebDAV 读取 / WebDAV 管理」权限约束，备份要上传 + 删除旧文件需要勾上 **WebDAV 管理**。令牌同样是明文存服务端，泄露后请到 OpenList 后台「其他设置」重置 Token。

### run_backup_now

无参数，不等定时立即备份：打包 9 张表 → `PUT` 上传 → 按 `keep_days` 用 `PROPFIND` 列目录删超期文件。返回文件名、体积、清理数量。没配地址返回 `missing_url`。

### prune_backups

无参数，只清理不备份。删的是文件名形如 `notes-backup-YYYY-MM-DD-HH-mm-ss.json` 且早于保留期的文件；网盘不支持 `PROPFIND` 时返回 `no_list`，此时清理不可用、上传不受影响。

**这一块的边界**：没有「列出远程备份文件」「从远程拉回来恢复」「改备份文件名」的接口；要恢复只能把文件拿到本地，再走网页「设置 → 备份 → 从备份导入」。

## 能力边界（2.0 之后）

| 想做的事 | 现在 | 做法 |
| --- | --- | --- |
| 删除笔记 | ❌ 仍无接口 | `update_note` 传 `status: "archived"`；真删请用户在前端操作 |
| 批量创建 / 批量更新 | ❌ 仍无接口 | 逐条调用；批量导入的次序与去重见 `knowledge-management.md` |
| 按标签 / 状态 / 类型筛选 | ✅ | `search_notes_advanced` 的 `tag` / `status` / `type` |
| 只找孤立的笔记 | ✅ | `search_notes_advanced` 的 `has_links: false`，或 `find_orphan_notes` |
| 列出整库并翻页 | ✅ | `list_notes` + `cursor`（每页 ≤50，稳定不重不漏） |
| 改名 / 删除分类、标签 | ✅ | `manage_categories` / `manage_tags` |
| 建立 / 删除两篇之间的关系 | ✅ | `link_notes` / `unlink_notes`（按 ID） |
| 查双向关联 | ✅ | `get_related_notes`（出+入）或 `get_backlinks`（只入） |
| 失效链接（写了标题但目标不存在） | ✅ | `find_broken_links` |
| 找重复笔记 | ✅ | `find_duplicate_notes` |
| 知识库总体情况 | ✅ | `get_knowledge_stats` |
| 移动分类分组 | ❌ | 分组调整只能在前端「编辑导航」 |
| 读取采集时间 | ❌ | 用 `get_note` 里的「更新」时间 |
| 整库导出 / 导入 | ❌ 只在网页 | 「设置 → 备份」导出 JSON、导入覆盖；MCP 不开放，避免误覆盖 |
| 备份到 WebDAV | ✅（2.2） | `configure_webdav_backup` 配置 + `run_backup_now` 立即跑 |
| 清理远程旧备份 | ✅（2.2） | `prune_backups`；网盘不支持 `PROPFIND` 时会失败 |
| 查看备份是否配好 / 上次结果 | ✅（2.2） | `get_backup_config` |
| 从远程备份恢复 | ❌ | 先把文件下载到本地，再在网页「设置 → 备份」导入 |

## 返回结构

`tools/call` 成功：

```json
{
  "jsonrpc": "2.0",
  "id": 4,
  "result": {
    "content": [{ "type": "text", "text": "已写入笔记《…》\nid：…" }],
    "isError": false
  }
}
```

- 业务失败（缺 title、关联目标不存在等）：`result.isError === true`，`content[0].text` 是原因。
- 协议层错误（未知工具、方法不存在）：顶层 `error` 字段。
- 所有工具返回的都是**一段纯文本**，没有结构化字段。要拿 id 只能从文本里解析 `id：` / `id: ` 后面那串。

## curl 自检

```bash
URL='https://xxx.workers.dev/mcp?key=...'

curl -s -X POST "$URL" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'

curl -s -X POST "$URL" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'

# 只读验证 key + 数据库都能通
curl -s -X POST "$URL" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_knowledge_stats","arguments":{}}}'

# 只读看备份配置（2.2+ 才有）
curl -s -X POST "$URL" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"get_backup_config","arguments":{}}}'
```

也可以直接跑 `scripts/check-mcp.sh`（握手 + 工具清单）或 `scripts/health-check.sh`（含只读调用）。

## 排错

| 现象 | 原因与处理 |
| --- | --- |
| 401 | 密钥不对，或刚点过「重新生成密钥」—— 回设置页复制新地址 |
| 405 | 用了 GET；只支持 POST |
| 客户端一直「连接中」 | 客户端选成了 SSE 类型。改选 Streamable HTTP / HTTP |
| `tools/list` 只有 5 个 | 服务端还是 1.x，**能用**（写入 / 读取 / 判定重复都不受影响）；要全文搜索、反链、体检再升级 Worker |
| 写入成功但列表看不到 | 列表按「更新」倒序时在最前；若在某分类下，切到「全部笔记」 |
| 分类没生效 | `category` 传成了 id；本服务只认名字（筛选参数才接受 id） |
| 标签少了 | 超过 12 个被截断；或某个名字是空串 / 只有 `#` |
| `source_url` 没存上 | 不是 http(s)，被 `safeUrl` 丢弃了（`ftp:`、`file:`、相对路径都不行） |
| 搜不到刚写的词 | 索引是写入时同步的；若刚迁移过数据库且没回填，先跑一次 `npm run reindex`（回填前搜索会自动走 LIKE，功能不坏） |
| `link_notes` 报 `target_not_found` | 目标 id 抄错了，或那篇已被删除；用 `search_notes_advanced` 重新拿 id |
| `configure_webdav_backup` 报「连接测试没过」 | 地址／端口不对、账号密码错，或网盘不让 Worker 访问；先核对地址是否带 `/dav/` 这类路径。配置不会被写入，原配置保持 |
| `tools/list` 里没有 4 个备份工具 | 服务端版本早于 2.2：备份就去网页「设置 → 备份」手动配，不影响写笔记 |
| 配了自动备份但没按时跑 | cron 触发器要**重新部署**才生效；另外当天已成功过会跳过，失败则在下一个整点重试 |
| `prune_backups` 返回 `no_list` | 网盘不支持 `PROPFIND` 列目录（少数轻量实现），清理不可用，让用户手动删 |
