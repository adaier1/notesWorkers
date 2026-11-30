# MCP 接口与能力边界

这份文档以 `src/index.js` 的实际实现为准，不是设计意图。参数限制、搜索范围、返回值都按代码写，踩坑点标了 ⚠️。

## 端点与鉴权

```
https://<你的域名>/mcp?key=<密钥>
```

- 密钥在笔记应用「设置 → MCP 服务」查看 / 复制 / 重新生成。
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
| `tools/list` | 全部工具定义 |
| `tools/call` | 调用工具 |
| `prompts/list` / `resources/list` | 都返回空数组 |

## 五个工具

### create_note

| 参数 | 类型 | 必填 | 实际行为 |
| --- | --- | --- | --- |
| `title` | string | 是 | 去掉首尾空白后必须非空，**截断到 200 字符** |
| `content` | string | 是 | 去空白后必须非空；**Markdown 正文，会 trim 首尾** |
| `category` | string | 否 | 按名字忽略大小写匹配，找不到**自动创建**；名字截断 40 字符；新分类挂到第一个 category 分组下（MCP 不能指定分组）。**省略 = 落在侧栏虚拟的「未分类」（`category_id` 为 null）；⚠️ 传字符串 `未分类` 会新建一个同名真实分类，不会进那个虚拟入口** |
| `categories` | string[] | 否 | 一次挂多个分类（一篇笔记可属多个分类），**最多 12 个**，去重；与 `category` 同时传会合并。不存在的名字同样自动创建 |
| `tags` | string[] | 否 | 每个名字去掉开头的 `#`、截断 30 字符；**最多取前 12 个**；不存在自动创建；大小写不敏感去重 |
| `kind` | enum | 否 | `doc`(默认) / `code` / `idea` / `todo` / `clip`。⚠️ 不传会变成 `doc` |
| `status` | enum | 否 | `active`(默认) / `draft` / `archived` |
| `pinned` | boolean | 否 | 置顶 |
| `source_url` | string | 否 | ⚠️ 只接受 `http(s)`；裸域名自动补 `https://`；其它协议（`javascript:`、`file:`）**静默丢弃**；截断 500 字符。单独存进「原文」字段，正文别重复贴 |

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
| `categories` | string[] | 同上，可一次限定多个分类名（OR 关系） |
| `limit` | number | 默认 10，夹在 1–50 |

返回「找到 N 篇」+ 每篇的序号、标题、id、分类、更新日期、摘要（正文前 180 字）。无结果时返回「没有找到匹配的笔记。」。

⚠️ 三个重要限制：

1. **不搜 `source_url`**。原文链接不在搜索范围内，所以判重不能指望「搜 URL」，必须靠标题里的 `owner/repo` 等标识，命中后再 `get_note` 核对 `source_url`。见 `deduplication.md`。
2. **不搜标签**。标签存在独立表里，只有正文里出现过该词才会命中。要按标签找，只能靠 `query` 猜正文用词，或 `list_categories` 看规模后逐篇确认。
3. **不能按 `status` / `kind` 过滤**。归档的笔记也会出现在结果里。
4. `query` 留空 = 按更新时间倒序返回最近 N 篇。这是目前唯一「列出笔记」的办法，审查时用它抽样。

### get_note

| 参数 | 必填 |
| --- | --- |
| `id` | 是 |

返回结构（注意正文前有一段元信息头，不要把它当成正文的一部分回写）：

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
| `content` | ⚠️ **整篇替换**。追加内容必须先 `get_note`，合并后传完整正文 |
| `category` | 按名字解析，不存在会新建；传空串 = 移回「未分类」 |
| `categories` | 分类名数组，**整体替换**该笔记的全部分类（可多个）；不传 = 保持原值 |
| `tags` | ⚠️ **整体替换**，不是追加。保留旧标签就把旧的一起传 |
| `kind` / `status` / `pinned` | 枚举 / 布尔 |
| `source_url` | 传空字符串 `""` 表示清空 |

返回「已更新笔记《标题》」。**不返回正文**，所以改完想核验要再 `get_note`。

⚠️ 常见事故：只传新写的 `content` → 旧内容全部丢失。这是这个工具唯一的严重风险，SKILL.md 已把它列为铁律。

### list_categories

无参数。返回：

```
分类：
- 开源项目（12 篇）
- 技术笔记（8 篇）

标签：#GitHub #Python #Docker
```

- 篇数统计**包含归档笔记**。
- 标签只列名字，不带数量。
- 没建过分类时返回「（还没有分类）」。

## 能力边界

| 想做的事 | 现状 | 替代做法 |
| --- | --- | --- |
| 删除笔记 | ❌ 无接口 | `update_note` 传 `status: "archived"` 归档；真删请用户在前端操作 |
| 批量创建 / 批量更新 | ❌ 无接口 | 逐条调用，逐条校验，见 `knowledge-management.md` 批量节 |
| 按标签筛选 | ❌ | 用关键词搜正文，或人工比对 `list_categories` |
| 按状态 / 类型筛选 | ❌ | 搜索后逐篇 `get_note` 看元信息 |
| 列出全部笔记 | ⚠️ 只能靠 `search_notes` 空 query，最多 50 篇 | 分页靠不同 `limit` 猜，无法翻页；要全量得靠前端 |
| 移动分类分组 | ❌ | 新分类固定挂第一个分组；分组调整只能在前端「编辑导航」 |
| 重命名分类 | ❌（MCP 无接口） | 用新名字 `update_note` 逐篇改；旧分类在前端删 |
| 读取采集时间 | ❌ | 用 `get_note` 里的「更新」时间；需要快照时间就在正文写明 |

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

- 业务失败（缺 title 等）：`result.isError === true`，`content[0].text` 是原因。
- 协议层错误（未知工具、方法不存在）：顶层 `error` 字段。
- 所有工具返回的都是**一段纯文本**，没有结构化字段。要拿 id 只能从文本里解析 `id：` 后面那串。

## curl 自检

```bash
URL='https://xxx.workers.dev/mcp?key=...'

curl -s -X POST "$URL" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'

curl -s -X POST "$URL" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'

# 只读验证 key + 数据库都能通
curl -s -X POST "$URL" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"list_categories","arguments":{}}}'
```

也可以直接跑 `scripts/check-mcp.sh`（握手 + 工具清单）或 `scripts/health-check.sh`（含只读调用）。

## 排错

| 现象 | 原因与处理 |
| --- | --- |
| 401 | 密钥不对，或刚点过「重新生成密钥」—— 回设置页复制新地址 |
| 405 | 用了 GET；只支持 POST |
| 客户端一直「连接中」 | 客户端选成了 SSE 类型。改选 Streamable HTTP / HTTP |
| `tools/list` 为空 | 服务端版本过旧，重新部署 Worker |
| 写入成功但列表看不到 | 列表按「更新」倒序时在最前；若在某分类下，切到「全部笔记」 |
| 分类没生效 | `category` 传成了 id；本服务只认名字 |
| 标签少了 | 超过 12 个被截断；或某个名字是空串 / 只有 `#` |
| `source_url` 没存上 | 不是 http(s)，被 `safeUrl` 丢弃了（`ftp:`、`file:`、相对路径都不行） |
