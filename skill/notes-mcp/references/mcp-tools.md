# MCP 接口参考

## 端点与鉴权

```
https://<你的域名>/mcp?key=<32 位密钥>
```

- 密钥在笔记应用的「设置 → MCP 服务」里查看、复制、重新生成。
- 也支持 `Authorization: Bearer <key>`（此时 URL 可以不带 `key`）。
- 协议：MCP Streamable HTTP，JSON-RPC 2.0，**返回 `application/json`，不开 SSE 长连接**。
- 方法：`POST` 调用，`DELETE` 结束会话（204），`OPTIONS` 预检（204）。`GET` 返回 405。

密钥错误时 HTTP 401，body 是 JSON-RPC 错误：

```json
{"jsonrpc":"2.0","id":null,"error":{"code":-32001,"message":"未授权：key 不正确或已重置"}}
```

## 协议方法

| 方法 | 说明 |
| --- | --- |
| `initialize` | 握手，返回 `protocolVersion`、`capabilities.tools`、`serverInfo`，以及一段 `instructions`（提示先抓原文再落库） |
| `ping` | 存活检查，返回 `{}` |
| `tools/list` | 返回全部工具定义 |
| `tools/call` | 调用工具 |
| `notifications/initialized` 等通知（无 `id`） | 返回 202，空 body |

## 工具

### create_note

写入一篇新笔记。

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `title` | string | 是 | 标题，建议 `owner/repo —— 一句话定位` |
| `content` | string | 是 | Markdown 正文 |
| `category` | string | 否 | 分类名，不存在会自动创建（挂在第一个分类分组下） |
| `tags` | string[] | 否 | 标签名，不存在自动创建，最多 12 个 |
| `kind` | enum | 否 | `doc` / `code` / `idea` / `todo` / `clip`，默认 `doc` |
| `status` | enum | 否 | `active` / `draft` / `archived`，默认 `active` |
| `pinned` | boolean | 否 | 是否置顶 |
| `source_url` | string | 否 | 原始文章 / 仓库链接，单独存进「原文」字段并显示在详情页元信息里（可点击打开）。正文里不要再重复贴这个地址 |

返回文本示例：

```
已写入笔记《microsoft/markitdown —— 把文档转成 Markdown 的 Python 工具》
id：07a7d9b6-…
分类：开源项目
标签：3 个
字数：139
```

### search_notes

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `query` | string | 标题 + 正文模糊匹配 |
| `category` | string | 限定分类名 |
| `limit` | number | 默认 10，最大 50 |

返回「找到 N 篇」+ 每篇的 id、标题、分类、更新日期、摘要。用于判重。

### get_note

| 参数 | 类型 | 必填 |
| --- | --- | --- |
| `id` | string | 是 |

返回标题、分类/类型/状态、更新时间与完整正文。修改前先用它拿到当前内容。

### update_note

只传要改的字段，其余保持原样。

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `id` | string | 必填 |
| `title` / `content` / `category` / `tags` / `kind` / `status` / `pinned` / `source_url` | — | 同 create_note |

注意：`content` 是**整篇替换**，不是追加。要追加内容时先 `get_note`，拼接后再传完整正文。`source_url` 传空字符串表示清空原文链接。

### list_categories

无参数。返回分类（含笔记数）与标签清单。分类可能为空 —— 说明这个笔记库还没建分类，第一次 `create_note` 时传 `category` 会自动建。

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

业务失败（例如缺 title）时 `result.isError` 为 `true`，`content[0].text` 里是原因；协议层错误则在 `error` 字段。

## curl 自检

```bash
URL='https://xxx.workers.dev/mcp?key=...'

curl -s -X POST "$URL" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'

curl -s -X POST "$URL" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}'
```

也可以直接跑 `scripts/check-mcp.sh`（见该脚本头部说明）。

## 排错

| 现象 | 原因与处理 |
| --- | --- |
| 401 | 密钥不对，或刚点过「重新生成密钥」——回设置页复制新地址 |
| 405 | 用了 GET；只支持 POST |
| 客户端一直「连接中」 | 客户端选成了 SSE 类型。改选 Streamable HTTP / HTTP |
| `tools/list` 为空 | 服务端版本过旧，重新部署 Worker |
| 写入成功但列表看不到 | 列表按「最近更新」排序时在最前；若在某个分类下，切到「全部笔记」看 |
| 分类没生效 | `category` 传的是 id 而不是名字；本服务只认名字 |
