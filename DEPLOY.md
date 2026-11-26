# 部署到 Cloudflare Workers

代码在 GitHub，部署由 **GitHub Actions** 跑，Cloudflare 只负责运行 Worker + 存 D1 数据。
所有密钥都放在 GitHub 的 Secrets / Variables 里，仓库里只有占位符 —— 公开仓库也不会泄露 Database ID、API Token、SESSION_SECRET。

从零到线上大约 10 分钟。

---

## 0. 准备

- 一个 Cloudflare 账号（免费版够用）
- 一个 GitHub 仓库（直接 Fork 本仓库也行）
- 本地 Node 18+（只在本地开发 / 本地发布时需要）

---

## 1. 创建 D1 数据库

控制台：**Storage & Databases → D1 SQL Database → Create**，名字填 `notes-db`。

或者命令行：

```bash
npx wrangler login
npx wrangler d1 create notes-db
```

创建完在详情页复制 **Database ID**（形如 `1a2b3c4d-1111-2222-3333-444455556666`），待会儿填进 GitHub Variables。

> 为什么要手工建：流水线只负责「迁移 + 部署」，不负责创建数据库资源。让 CI 自动建库，一旦配置错位就会造出一堆重复的空库。

---

## 2. 创建 API Token

打开 **Cloudflare → My Profile → API Tokens → Create Token → Create Custom Token**，权限：

| 资源 | 权限 | 用途 |
| --- | --- | --- |
| Account → Workers Scripts | Edit | 部署 Worker |
| Account → D1 | Edit | 执行数据库迁移 |
| Account → Account Settings | Read | Wrangler 读取账号信息 |

**Account Resources** 选你实际部署的那个账号。创建后复制 Token（只显示一次），直接粘到 GitHub，别贴到任何聊天窗口或代码里。

> 如果首次部署报权限不足（`Authentication error` / `code: 10000`），检查 Token 是不是只给了某个具体 Worker 的权限；本项目需要 Account 级的 Workers Scripts:Edit。

---

## 3. 写入 GitHub Secrets 与 Variables

仓库 → **Settings → Secrets and variables → Actions**。

### Secrets（加密，日志里自动打码）

| Name | Value | 用途 |
| --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | 第 2 步的 Token | 授权部署 |
| `SESSION_SECRET` | `openssl rand -hex 32` 的输出 | Worker 会话签名密钥 |

### Variables（明文，但不会写进仓库文件）

| Name | Value | 用途 |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | 控制台的 32 位账号 ID | 指定 Cloudflare 账号 |
| `D1_DATABASE_ID` | 第 1 步的 Database ID | 指定你的数据库 |

账号 ID 在控制台任意页面右侧栏 **Account ID**，或 URL `dash.cloudflare.com/<这一段>` 里。

> Database ID 和 Account ID 不是密码，但放进 Variables 就不会出现在公开源码里；每个 Fork 的用户各填自己的一份，互不干扰。

---

## 4. 仓库里的占位符与注入脚本

`wrangler.jsonc` 不写真实 id：

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "notes-db",
    "database_id": "__D1_DATABASE_ID__",   // ← 运行时由脚本替换
    "migrations_dir": "migrations"
  }
]
```

`scripts/prepare-config.js` 在部署前做四件事，任何一项不过就以退出码 1 中止（不会发出半成品）：

1. 用 `D1_DATABASE_ID` 替换占位符，**只改 CI 运行环境里的文件**，不回写仓库；
2. 校验 `wrangler.jsonc`：D1 绑定是否叫 `DB`、`database_name`、`migrations_dir`、静态资源目录、入口文件；
3. 校验迁移目录：至少有 `.sql`、文件名符合 Wrangler 的「数字前缀」约定（`0002_xxx.sql`）；
4. `--ci` 模式下校验 `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`、`SESSION_SECRET` 是否就位且长度合理。

本地想单独体检：

```bash
npm run config:prepare          # 需要 D1_DATABASE_ID
node scripts/prepare-config.js --ci   # 再加三个密钥环境变量，模拟 CI
```

---

## 5. 触发部署（手动）

工作流**只支持手动触发**，`push` 不会自动上线：

**Actions → Deploy to Cloudflare → Run workflow → 分支选 `main` → Run**。

这样发布时机完全可控：几次提交可以攒在一起发，数据库迁移也能挑空闲时段执行。如果确实想要 push 即部署，把 `.github/workflows/deploy.yml` 的 `on:` 加回 `push: branches: [main]` 即可。

工作流（`.github/workflows/deploy.yml`）顺序：

| 步骤 | 做什么 |
| --- | --- |
| Checkout / Setup Node / `npm ci` | 拉源码、装依赖（`package-lock.json` 已提交，所以用 `npm ci`） |
| Prepare and validate configuration | 注入 D1 id + 全套检查，不合格立即停 |
| Apply D1 migrations | `wrangler d1 migrations apply DB --remote`，没有新迁移会跳过 |
| Deploy Worker | `cloudflare/wrangler-action@v4` 执行 `wrangler deploy` |
| 同步密钥 | 同一步里通过 `secrets: SESSION_SECRET` 把 Secret 写进 Worker 运行时 |
| Summary | 把部署域名和 commit 写进 Actions 摘要 |

日志里看到 `✅ 0001_init.sql`、`Uploaded`、`Deployment complete` 就是成功。末尾会打印访问地址：

```
https://notes-workers.<你的子域>.workers.dev
```

---

## 6. 关掉 Cloudflare 的 Git 自动部署

如果之前在控制台开过 **Workers & Pages → 你的 Worker → Settings → Build** 的 Git 连接 / 自动部署，先断开或关闭。

否则每次 push 都会让 Cloudflare 那套自动部署一次（它不跑 D1 迁移），可能把你手动发布的版本覆盖掉。

本项目**只保留 GitHub Actions 一条部署路径**。

---

## 7. 首次进入

1. 打开访问地址，用 **admin / admin123** 登录（首次登录会把这份凭据写进 D1）。
2. 立刻进左下「设置」→ 改成自己的账号密码，页面上的黄色提示消失即生效。
3. 「设置 → MCP 服务」里有带 key 的地址，需要的话复制到 Cherry Studio / Cursor 等客户端。

---

## 8. 绑定自己的域名（可选）

控制台 → **Workers & Pages → notes-workers → Settings → Domains & Routes → Add → Custom domain**，填 `notes.你的域名.com`（域名需托管在 Cloudflare，证书自动签发）。

绑好后建议把 `workers.dev` 子域关掉：
**Settings → Domains & Routes → workers.dev → Disable**。

---

## 9. 之后怎么更新

| 改动 | 操作 |
| --- | --- |
| 前端 / 后端代码 | push 到 `main` → Actions 页面手动 Run workflow |
| 数据库结构 | 新增 `migrations/0002_xxx.sql` → push → 手动 Run workflow，迁移先于代码执行 |
| 会话密钥 | 改 GitHub Secret `SESSION_SECRET`，再跑一次 workflow（每次部署都会同步） |
| 换数据库 | 改 GitHub Variable `D1_DATABASE_ID`，重跑 workflow |

新增迁移的正确姿势：

```bash
# 1. 新建 migrations/0002_add_source.sql，编号递增，一条一个文件，写纯 SQL
# 2. 本地先验证
npx wrangler d1 migrations apply notes-db --local
# 3. 提交并 push，然后在 Actions 手动 Run workflow，远程迁移会先于部署执行
```

想确认远程状态：

```bash
npx wrangler d1 migrations list notes-db --remote
```

> 迁移是单向的：已执行的文件记在 `d1_migrations` 里，不会再跑第二遍。要回滚就另写一个反向迁移（如 `0003_drop_xxx.sql`），不要删改已上线的迁移文件。

---

## 10. 本地开发 / 本地发布

```bash
npm install
npm run dev
```

`dev` 挂了 `predev`，启动前自动补齐本地迁移（首次会自动建库建表）；占位符对本地库没有影响，不需要填 id。`.dev.vars` 里只放 `SESSION_SECRET`，本地用 `admin` / `admin123` 登录。

不走 Actions、直接从本机发布：

```bash
# macOS / Linux
D1_DATABASE_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx npm run deploy

# Windows PowerShell
$env:D1_DATABASE_ID="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"; npm run deploy
```

这条命令 = 注入 id → 应用远程迁移 → `wrangler deploy`（依赖 `wrangler login` 的本地凭据）。

---

## 11. 发布后自检

```bash
# 服务活着
curl https://notes-workers.<子域>.workers.dev/api/health
# 未登录访问接口应当是 401
curl -o /dev/null -w "%{http_code}\n" https://notes-workers.<子域>.workers.dev/api/bootstrap
# MCP 连通性（地址从设置页复制）
NOTES_MCP_URL='https://.../mcp?key=...' bash skill/notes-mcp/scripts/check-mcp.sh
```

---

## 常见问题

| 现象 | 原因与处理 |
| --- | --- |
| Actions 在「Prepare and validate configuration」失败 | 日志里会逐条列出问题（缺哪个 Secret / id 格式不对 / 迁移文件命名不合规）。按 `↳` 提示补上重跑 |
| `Authentication error [code: 10000]` | Token 权限不足或 Account ID 不匹配。回第 2、3 步，Token 需要 Account 级 Workers Scripts:Edit + D1:Edit |
| `D1_DATABASE_ID 格式不对` | 复制成了 database_name 或带空格。Database ID 是 UUID 形式，用 `npx wrangler d1 list` 确认 |
| `No migrations to apply` 但线上缺表 | 该库之前手工建过表，`d1_migrations` 已把 0001 记为已应用；直接写 `0002_xxx.sql` 补差量 |
| 同一次 push 部署了两次 | Cloudflare 侧的 Git 自动部署没关，回第 6 步 |
| push 之后线上没变化 | 这是预期行为：工作流只支持手动触发，去 Actions → Deploy to Cloudflare → Run workflow |
| 页面能打开但登录报 500，日志有 `no such table: notes` | 远程库没跑迁移。Actions 日志看 Apply D1 migrations 那步，或本地 `npx wrangler d1 migrations apply notes-db --remote` |
| 打开是 404 / 只有 API 能用 | `assets.run_worker_first` 被改成 `false`，`/api/*` 会被静态资源抢走 |
| 静态资源 404 | `assets.directory` 指向的 `./public` 不存在，或发布时没带上 |
| 登录一直提示「账号或密码不正确」 | 首次要用 `admin` / `admin123`；改过又忘了 → `npx wrangler d1 execute notes-db --remote --command "DELETE FROM auth"`，下次登录恢复初始凭据 |
| 登录成功但刷新又退出 | 浏览器禁了 Cookie，或从 http 访问（Cookie 的 `Secure` 只在 https 下设置） |
| MCP 返回 401 | 密钥失效或复制不全；设置页点「重新生成密钥」拿新地址 |
| MCP 客户端一直「连接中」 | 客户端类型选错了，要选 **Streamable HTTP / HTTP**，不是 SSE |
| 部署报 `workers.dev subdomain required` | 账号还没注册 workers.dev 子域，按提示选一个 |

## 查看日志与排错

```bash
npx wrangler tail                  # 实时看线上日志（含 /api 报错）
npx wrangler deployments list
```

- 构建/部署问题看 **GitHub → Actions → 对应 run** 的日志
- 运行时问题看 **Cloudflare → Workers & Pages → notes-workers → Logs**（已开启 observability）或 `wrangler tail`

## 成本

Workers 免费额度：每天 10 万次请求、D1 免费 5GB 存储 + 每天 500 万行读。个人笔记场景基本用不完。GitHub Actions 公开仓库免费、私有仓库每月 2000 分钟（本项目一次部署 1～2 分钟）。
