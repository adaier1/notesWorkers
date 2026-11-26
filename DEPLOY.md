# 部署到 Cloudflare Workers

从零到线上可访问，大约 10 分钟。全程用命令行（Wrangler），因为本项目有**静态资源 + D1 绑定**，控制台网页版只能查看和改配置，不能上传这些文件。

## 0. 准备

- 一个 Cloudflare 账号（免费版够用）
- 本地 Node 18+（`node -v` 确认）
- 仓库已克隆到本地并装好依赖：

```bash
git clone https://github.com/adaier1/notesWorkers.git
cd notesWorkers
npm install
```

## 1. 登录 Cloudflare

```bash
npx wrangler login
```

浏览器会弹出授权页，点 **Allow**。终端显示 `Successfully logged in` 即可。

> 无图形界面的服务器上，改用 `npx wrangler login --browser=false` 拿到链接，在别的设备打开授权。

## 2. 创建 D1 数据库

```bash
npx wrangler d1 create notes-db
```

输出里有一行 `database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"`，复制这个 id。

> 控制台等价操作：**Storage & Databases → D1 SQL Database → Create**，名字填 `notes-db`，创建后在详情页也能看到 Database ID。

## 3. 把 database_id 填进配置

打开 `wrangler.jsonc`，替换这一行：

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "notes-db",
    "database_id": "REPLACE_WITH_YOUR_D1_DATABASE_ID"   // ← 换成上一步的 id
  }
]
```

`binding: "DB"` 别改，代码里就是靠它拿数据库的。这个 id 不是密钥，可以提交到仓库。

## 4. 在远程库建表

```bash
npx wrangler d1 execute notes-db --remote --file=./schema.sql
```

会看到一串 `"success": true`。想确认表建好了：

```bash
npx wrangler d1 execute notes-db --remote --command "SELECT name FROM sqlite_master WHERE type='table'"
```

应该能看到 `notes / categories / tags / nav_groups / auth / app_settings`。

> 注意 `--remote`：不加它是改本地库，线上不会生效。

## 5. 设置会话密钥

```bash
# macOS / Linux
npx wrangler secret put SESSION_SECRET   # 粘贴：openssl rand -hex 32 的输出

# Windows PowerShell
npx wrangler secret put SESSION_SECRET   # 粘贴：[guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
```

不设也能跑，但会用代码里的兜底字符串，安全性差；换了密钥等于让所有已登录设备下线。

## 6. 发布

```bash
npx wrangler deploy
```

成功后会打印访问地址，形如：

```
https://notes-workers.<你的子域>.workers.dev
```

第一次如果提示要注册 `workers.dev` 子域，按提示选一个即可（每个账号一个，之后所有 Worker 共用）。

## 7. 首次进入

1. 打开上面的地址，用 **admin / admin123** 登录（首次登录会把这份凭据写进 D1）。
2. 立刻进左下「设置」→ 改成自己的账号密码。页面上的黄色提示消失就说明生效了。
3. 「设置 → MCP 服务」里能看到带 key 的地址，需要的话复制到 Cherry Studio / Cursor 等客户端。

## 8. 绑定自己的域名（可选）

控制台 → **Workers & Pages → notes-workers → Settings → Domains & Routes → Add → Custom domain**，填 `notes.你的域名.com`，Cloudflare 会自动加 DNS 记录并签发证书（域名需托管在 Cloudflare）。

绑好后建议把 `workers.dev` 子域关掉，少一个入口：
**Settings → Domains & Routes → workers.dev → Disable**。

## 9. 之后怎么更新

改了代码，一条命令重新发布：

```bash
npx wrangler deploy
```

只改了数据库结构时，补跑一次建表（`schema.sql` 用的是 `CREATE TABLE IF NOT EXISTS`，重复执行安全）：

```bash
npx wrangler d1 execute notes-db --remote --file=./schema.sql
```

### 可选：接 GitHub 自动部署

控制台 → **Workers & Pages → Create → Connect to Git** → 选 `adaier1/notesWorkers`：

- Build command：`npm install`
- Deploy command：`npx wrangler deploy`
- 然后在项目的 **Settings → Bindings** 里确认有 `DB`（D1，选 `notes-db`）和 `ASSETS`（静态资源）

配好后每次 push 到 `main` 都会自动发一版。注意：自动部署用的是仓库里的 `wrangler.jsonc`，所以第 3 步的 `database_id` 必须先提交进去。

## 10. 发布后自检

```bash
# 服务活着
curl https://notes-workers.<子域>.workers.dev/api/health
# 未登录访问接口应当是 401
curl -o /dev/null -w "%{http_code}\n" https://notes-workers.<子域>.workers.dev/api/bootstrap
# MCP 连通性（地址从设置页复制）
NOTES_MCP_URL='https://.../mcp?key=...' bash skill/notes-mcp/scripts/check-mcp.sh
```

## 常见问题

| 现象 | 原因与处理 |
| --- | --- |
| `Couldn't find a D1 DB with the name or binding 'notes-db'` | `wrangler.jsonc` 里的 `database_id` 还是占位符，或复制错了。回第 3 步 |
| 页面能打开但登录报 500，日志里有 `no such table: notes` | 远程库没建表，或漏了 `--remote`。回第 4 步 |
| 打开是 404 / 只有 API 能用 | `assets.run_worker_first` 被改成了 `false`，`/api/*` 会被静态资源抢走 |
| 静态资源 404 | `assets.directory` 指向的 `./public` 不存在，或发布时没带上 |
| 登录一直提示「账号或密码不正确」 | 首次要用 `admin` / `admin123`；改过又忘了 → `npx wrangler d1 execute notes-db --remote --command "DELETE FROM auth"`，下次登录恢复初始凭据 |
| 登录成功但刷新又退出 | 浏览器禁了 Cookie，或从 http 访问（Cookie 的 `Secure` 只在 https 下设置，用 workers.dev 或自定义域名即可） |
| MCP 返回 401 | 密钥失效或复制不全；设置页点「重新生成密钥」拿新地址 |
| MCP 客户端一直「连接中」 | 客户端类型选错了，要选 **Streamable HTTP / HTTP**，不是 SSE |
| 部署报 `workers.dev subdomain required` | 账号还没注册 workers.dev 子域，按提示选一个 |

## 查看日志与排错

```bash
npx wrangler tail          # 实时看线上日志（含 /api 报错）
npx wrangler deployments list
```

控制台 → **Workers & Pages → notes-workers → Logs** 也能看实时日志（已开启 observability）。

## 成本

Workers 免费额度：每天 10 万次请求、D1 免费 5GB 存储 + 每天 500 万行读。个人笔记场景基本用不完。
