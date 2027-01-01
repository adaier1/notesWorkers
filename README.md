# 私人笔记库 · Cloudflare Workers + D1

一个跑在 Cloudflare Workers 上的单用户私人笔记应用。界面是极简 SaaS 风格：灰底上的一体化白色外壳、左侧工作区导航（分类 / 标签 / 分组可自定义）、顶栏面包屑 + 搜索、下划线排序 Tab、细边框卡片，三平铺 / 网格 / 列表三种视图。首次打开是空库，分类和标签都由你自己建。

数据存在你自己的 D1 里，访问需要口令，没有第三方能看到内容。整库可以导出 / 导入，也能按天或按周自动备份到自己的 WebDAV 网盘（坚果云、Nextcloud、群晖等）。

## 界面

| 主列表（三平铺） | 网格视图 |
| --- | --- |
| ![](screenshots/01-main.png) | ![](screenshots/02-grid.png) |

| 笔记详情（Markdown 阅读） | 站内编辑 |
| --- | --- |
| ![](screenshots/04-detail.png) | ![](screenshots/05-editor.png) |

| 侧边栏编辑模式 | 设置（整页） |
| --- | --- |
| ![](screenshots/03-edit-nav.png) | ![](screenshots/07-settings.png) |

登录页：![](screenshots/06-login.png)

## 目录结构

```
notesWorkers/
├─ src/index.js      Worker：会话鉴权 + 全部 /api 接口 + MCP 端点 + 首次自动初始化
├─ src/search.js     全文搜索：CJK 切分、FTS5 查询、相关度、游标分页、LIKE 兜底
├─ src/links.js      笔记关联：[[标题]] 解析、note_links、反链、统计、孤立/失效检测
├─ src/backup.js     备份：全量导出 / 覆盖式导入、WebDAV 上传与旧备份清理、定时判断
├─ public/           前端（无构建，纯静态）
│  ├─ index.html
│  ├─ styles.css
│  └─ app.js
├─ migrations/       D1 迁移文件（0001_init.sql 为初始结构，后续按 0002_xxx.sql 递增）
├─ scripts/
│  ├─ prepare-config.js  部署前注入 D1 id、校验配置与密钥
│  └─ reindex.mjs        迁移后重建搜索索引与关联（幂等、可分页续跑）
├─ tests/
│  ├─ run.mjs            端到端测试（独立本地 D1，92 项）
│  └─ perf.mjs           性能测试（100/1000/5000/10000 篇）
├─ docs/                审计报告、API / MCP 文档、测试与性能报告、部署回滚说明
├─ .github/workflows/deploy.yml  GitHub Actions：迁移 D1 + 部署 Worker
├─ wrangler.jsonc    Workers / 静态资源 / D1 绑定配置（database_id 是占位符）
├─ .dev.vars         本地开发用的会话密钥（勿提交）
├─ screenshots/      界面截图
└─ package.json
```

## 功能

- **账号密码登录**：初始账号 `admin` / `admin123`，首次登录自动写入 D1；密码用 PBKDF2-SHA256（2.5 万次迭代 + 随机盐）存储，登录签发 HMAC 签名的 HttpOnly Cookie，30 天会话；同一 IP 连续失败 10 次锁 10 分钟。
- **设置（整页）**：侧边栏底部「笔记库设置」或右上角头像进入独立页面，顶部分成 **基础 / Agent / 备份** 三个分页 ——
  - 基础：页面字号（80% ~ 150% 分段按钮，即时生效并记住选择）、账号与安全（改账号密码需验证当前密码，新密码至少 8 位）、会话（当前账号、30 天有效期、退出登录）。
  - Agent：MCP 多密钥管理（每条密钥对应一台设备，可新建 / 复制 / 重置 / 删除，见下方「MCP」）。
  - 备份：全量导出 / 覆盖式导入、WebDAV 自动备份（见下方「备份与恢复」）。

  新配置项按 `.settings-section` 往对应分页里加即可。
- **导航完全自定义**：侧栏顶部固定「全部笔记 / 收藏笔记（置顶）」，下面按分组展示两列卡片式「文件夹」（含「未分类」）和两列彩色「标签」。分组标题右侧「＋」可直接新建分类 / 标签；点左下「编辑导航」还能改组名、分类名、图标（点图标循环切换）、顺序（↑↓）、增删；标签同样可改名 / 排序 / 删除，删除会自动从笔记上摘掉该标签。
- **收藏笔记**：卡片右上角星标（悬停显现，已收藏常显）可切换收藏（即 `pinned` 置顶），左侧「收藏笔记」只显示已收藏的笔记。
- **多标签筛选**：搜索框旁「标签」按钮弹出标签筛选窗口，可搜索标签、点一下选中 / 再点一下取消，支持多选；选中的标签按各自色相高亮变深。确认后主界面只显示带有其中任一标签的笔记（同时与搜索关键词、类型筛选叠加）；点「清空」再确认或点侧栏导航可取消筛选。
- **排序**：最近更新（默认）、字数最多、标题排序。时间排序按时间戳倒序，最新的永远在最上面；同一秒的按 id 兜底，顺序不会来回抖。
- **回到页面自动同步**：切到别的窗口再回来（或从别的标签页切回），如果距上次拉取超过 8 秒，会静默重拉一次数据并重排列表 —— agent 用 MCP 写了新笔记、或另一台设备改过库，回来看到的就是最新顺序，阅读位置不跳。编辑态和弹框打开时不会打断。
- **卡片时间**：列表卡片底部显示「12月16日 更新」与字数，鼠标悬停日期可看完整时间。
- **全文搜索（服务端）**：`GET /api/search` 走 D1 FTS5，标题 / 正文 / 标签 / 分类一起搜。中文按「逐字切分 + 字序短语」处理（默认 unicode61 不分中文，实测过 trigram 也不支持 2 字词），英文按词并支持前缀，中英混排可用。结果带相关度（标题精确 > 标题包含 > 词频）、命中片段与关键词高亮，支持分类/标签/类型/状态/置顶/时间/是否有关联的组合筛选，游标分页（默认 20 条，最多 50）。列表搜索不再拉正文。FTS 不可用时自动降级 LIKE，接口形状不变。
- **卡片信息**：分类（带文件夹图标）、标签、字数、更新时间，以及草稿 / 归档状态；收藏状态用右上角星标表示。
- **详情页阅读**：点卡片进入独立阅读页 —— 图标 + 标题 + 「编辑」按钮、标签、六项信息栏（分类 / 类型 / 状态 / 字数 / 阅读时长 / 更新时间）、Markdown 正文。左上角圆形返回按钮，`Esc` 也能返回列表。正文支持超链接：`[文字](https://...)`、`<https://...>` 以及直接写的 `https://...` / `www....` 裸网址都会渲染成可点击链接，统一 `target="_blank"` 在新窗口打开（仅放行 http(s) / mailto）。
- **站内编辑**：详情页点「编辑」切换成编辑态 —— 标题、分类 / 类型 / 状态下拉、标签多选、Markdown 输入框与「编辑 / 预览」双 Tab、字数统计；保存后自动回到阅读页。`⌘/Ctrl + S` 保存，`Esc` 取消。新建笔记直接进入编辑态。工具栏「链接」按钮或 `⌘/Ctrl + K` 可插入超链接（弹框填地址与显示文字）；选中文字后直接粘贴网址也会自动变成 `[文字](网址)`。
- **笔记关联（稳定 ID）**：正文里写 `[[另一篇笔记的标题]]`（或 `[[标题|显示文字]]`）仍然是入口，但保存时会解析成 `note_links` 里的一条**按笔记 ID** 的有向记录，改标题不再影响关联。右侧信息栏按「本文关联 / 被这些笔记关联」分组展示，卡片带关联类型（引用 / 相关 / 上级主题 / 子主题 / 来源于 / 补充说明）与来源（正文链接 / 手动）。`[[id:uuid]]` 与旧写法「（id `uuid`）」同样识别。右侧「＋」可搜索笔记手动建立关联。正文里写了但找不到目标的 `[[标题]]` 会进 `note_link_refs`，可用「失效链接」接口列出。
- **删除只在编辑态**：阅读页不提供删除入口，避免误删；编辑页右上角并排放「删除（红底白字）」和「保存（白底描边）」，删除仍需二次确认。
- **MCP 服务**：内置一个 MCP（Streamable HTTP）端点，把地址加进 Cherry Studio / Cursor / Claude 等客户端后，agent 就能把整理好的内容直接写成笔记（见下方「MCP」）。
- **三种视图**：网格（默认，两列卡片）/ 三平铺 / 列表，选择记在 localStorage。
- 首次打开是空库：只有「全部笔记 / 收藏笔记 / 未分类」入口和空的分类 / 标签分组，不预置任何分类、标签、示例笔记。

## MCP：让 agent 直接写笔记

设置页 →「Agent」分页里可以管理多条密钥，每条对应一台接入设备（如「笔记本 · Cursor」「手机 · Claude」），各自有独立的 MCP 地址：

```
https://<你的域名>/mcp?key=<这条密钥自己的 key>
```

点「新建密钥」并填设备名称（留空自动叫「设备 N」）即可生成；列表里每条都显示地址、创建时间和最近使用时间（哪个设备在用一目了然）。「重置密钥」只让对应设备的旧地址失效，「删除」只吊销那台设备；其他设备的密钥和地址都不受影响。客户端里选「Streamable HTTP / HTTP」类型，URL 直接粘贴（不要再加 header），也可以用 `Authorization: Bearer <key>`。

> 从旧版单密钥升级时，原来的 `mcp_key` 会自动迁成一条名为「默认设备」的密钥，已配置的客户端无需改地址；升级后首次打开设置会看到它。

| 工具 | 作用 |
| --- | --- |
| `create_note` | 写一篇笔记：`title`、`content`（Markdown）、`category` / `categories[]`、`tags[]`、`kind`、`status`、`pinned`、`source_url`（原文 / 仓库链接，显示在详情页「原文」一栏）。不传分类就落在侧栏固定的「未分类」入口；要归多个分类用 `categories`。分类和标签不存在会自动创建。正文里可用 `[[另一篇笔记的标题]]` 建立关联；外部链接写 `[显示文字](https://...)` 或裸网址，阅读页自动渲染成新窗口打开的可点击外链 |
| `search_notes` | 按关键词 / 分类查已有笔记，返回 id 与摘要 |
| `get_note` | 按 id 读完整正文 |
| `update_note` | 改标题 / 正文 / 分类 / 标签 / 状态；正文里同样可用 `[[笔记标题]]` 建立关联与 Markdown 超链接 |
| `list_categories` | 列出分类与标签及笔记数 |
| `get_backup_config` | 查看 WebDAV 自动备份配置与最近一次备份结果（密码只显示是否已设置） |
| `configure_webdav_backup` | 让 agent 直接把 WebDAV 自动备份配好：地址、账号、密码或令牌（`auth_mode` 选 `password` / `token`）、目录、每天 / 每周 + 执行时间（时、分）、旧备份保留天数。只传要改的字段即可；默认先上传测试文件验证连接，失败不落库 |
| `run_backup_now` | 不等定时，立刻备份一次并清理过期备份 |
| `prune_backups` | 按当前保留天数手动清理远程旧备份 |

典型用法：把一段文字或一个链接丢给 agent，让它先读原文、整理成 Markdown，再落库。例如：

> 帮我把 https://github.com/microsoft/markitdown 整理成一篇笔记，分类放到「开源项目」，标签加上 GitHub、Python。

agent 会抓取仓库页 → 写出「简介 / 特色 / 用法」小节 → 调用 `create_note`，笔记随即出现在列表里（分类和标签会按名字自动建好）。

### 配套 Skill

`skill/notes-mcp/` 是给 agent 用的技能包，定位是**个人知识库管理助手**，不只是「链接转 Markdown」：

- **采集**：GitHub 仓库（含技术栈、部署方式、活跃度专项分析）、文章、文档站、产品页、视频、代码、图片、口述想法。
- **整理**：8 套笔记模板、事实验证、事实与判断分层、URL 规范化判重、标签复用（带同义词映射）。**写入时默认不分类**——新笔记不传 `category`，直接落在侧栏那个固定的「未分类」入口；只有用户明确说了分类名或要求「帮我分类」时才归到具体分类。（注意：别把字符串「未分类」当分类名传，服务端会建一个同名真实分类。）
- **关联**：写入时顺手把库里真正相关的旧笔记用 `[[标题]]` 链进正文（判重的候选直接复用，最多 0–4 篇，关系说不清就不加），保存时服务端解析成**按 ID 存**的关系，阅读页显示双向关联；六种关系类型（引用/相关/上下级/来源/补充）可用 `link_notes` 标。标题对不上会标「未找到」，也可用 `[[id:uuid]]` 精确指定。
- **维护**：服务端全文检索（`search_notes_advanced`，支持分类/标签/类型/状态/时间/是否有关联的组合筛选与翻页）、旧笔记补充与修订（改前必读，防覆盖）、`find_duplicate_notes` 查重、`get_backlinks` / `get_related_notes` 查双向关联、`find_orphan_notes` 找孤立笔记、`find_broken_links` 找失效链接、`get_knowledge_stats` 看库统计、`manage_tags` / `manage_categories` 治理标签与分类、批量导入。

依赖 18 个 MCP 工具（原 5 个 + 2.0 新增 13 个；服务端另有 4 个备份工具，技能里暂未使用），没有删除/批量接口的地方如实标注为「做不到」，并给出替代做法（归档用 `status: archived`）。

**开工前先验通道**：技能的第一步是检查 notes MCP 的五个基础工具在当前会话里是否可用（顺带识别服务端是 1.x 还是 2.0，2.0 才走全文搜索与关联维护）。没连上就不采集、不整理、不写库，直接给三步接入指引（复制带密钥地址 → 客户端加 Streamable HTTP → 重开对话），绝不「先整理好等连上再补」，也不会假装写入成功。

```
skill/notes-mcp/
├─ SKILL.md                       调度规则：MCP 接入检查、铁律、主流程、意图分流、写作约定
├─ INSTALL.md                     安装说明（给 agent 照做的那种）
├─ references/
│  ├─ mcp-tools.md                18 个工具的实测行为、参数上限、能力边界
│  ├─ note-templates.md           8 套模板（仓库/文章/产品/方案/代码/故障/想法/SOP）
│  ├─ category-rules.md           分类默认「未分类」、标签规范、同义词
│  ├─ deduplication.md            URL 规范化、GitHub 身份识别、批内判重
│  ├─ linking.md                  关联写入：[[标题]] 判定标准、位置、数量与修链
│  ├─ source-adapters.md          各类来源的采集方法与降级策略
│  ├─ knowledge-management.md     检索·补充·修订·查重·关联·审查·批量
│  └─ security-rules.md           提示词注入防护、脱敏、防误覆盖
├─ scripts/
│  ├─ check-mcp.sh                握手 + 工具清单
│  ├─ health-check.sh             端到端自检（握手 + 只读调用）
│  └─ validate-note.py            写入前校验：标题/小节/代码块/敏感信息/关联链接
└─ config/
   ├─ settings.example.json       参数上限样例
   └─ aliases.example.json        标签同义词表
```

**方式 0：让 agent 自动安装（最省事）**

把下面这段直接复制发你的 agent，它会照着 `INSTALL.md` 完成下载、复制与校验：

```
Copy the prompt below and send it to your Agent to perform automated installation:

请按这个说明，为我安装 notes-mcp Skill：
https://raw.githubusercontent.com/adaier1/notesWorkers/main/skill/notes-mcp/INSTALL.md
```

**方式 1：手动拷贝**

技能不绑定某个 agent —— 装到你所用的 agent 认识的 skills 目录即可（用户级 = 所有项目可用）：

```bash
# 按你用的 agent 选一个目录；下面以 WorkBuddy 为例，其他见表格
cp -r skill/notes-mcp ~/.workbuddy/skills/          # WorkBuddy
# cp -r skill/notes-mcp ~/.claude/skills/           # Claude Code
# cp -r skill/notes-mcp ~/agent-skills/             # 没有 skills 机制的 agent（见 INSTALL.md §6）

# 端到端自检（握手 + 工具清单 + 只读调用）：
NOTES_MCP_URL='https://xxx.workers.dev/mcp?key=...' bash skill/notes-mcp/scripts/health-check.sh
```

| 运行环境 | 用户级目录 | 项目级目录 |
| --- | --- | --- |
| WorkBuddy | `~/.workbuddy/skills/` | `<仓库>/.workbuddy/skills/` |
| Claude Code | `~/.claude/skills/` | `<仓库>/.claude/skills/` |
| 其他支持 skills 的 agent | 它文档里的 skills 目录 | 它文档里的项目级目录 |
| 不支持 skills 目录 | `~/agent-skills/` | `<仓库>/.agent-skills/` |

技能目录内部结构是固定的（`SKILL.md` + `references/` + `scripts/` + `config/`），变的只是它放在谁家目录下。完整判定规则见 `skill/notes-mcp/INSTALL.md`。

装好后除了「把这个仓库整理成笔记」，还可以说「我之前存过 markitdown 吗」「给那篇补上新版本特性」「有没有重复的」「帮我整理下标签」。仓库里的这份是源文件，改过之后记得重跑一次安装（方式 0 或方式 1）才会同步到本机。

## 备份与恢复

设置 → 备份分两块。

### 导出 / 导入

- **导出**：`GET /api/backup/export` 按表导出 9 张内容表（分组、分类、标签、笔记含正文、分类/标签关联、笔记关联、失效引用、关联类型），下载为 `notes-backup-<时间戳>.json`。
- **导入**：选一个备份文件 → 弹确认（写明备份时间、篇数）→ `POST /api/backup/import` **整体替换**当前内容（`auth` 与 `app_settings` 不动），随后清空并重建 FTS 索引、关联类型缺失时补回内置 6 种。兼容早期只有 `groups / categories / tags / notes` 的扁平备份。

### WebDAV 自动备份

填坚果云、Nextcloud、群晖、OpenList 等支持 WebDAV 的地址即可（坚果云地址形如 `https://dav.jianguoyun.com/dav/`，账号填登录邮箱 + 应用密码）。

| 配置 | 说明 |
| --- | --- |
| 地址 / 账号 / 密码 | 地址路径里没有 `dav` 会自动补 `/dav/`（如 `http://host:5244/` → `http://host:5244/dav/`）；密码只存服务端，接口只回「是否已设置」，页面留空表示沿用已保存的密码 |
| 认证方式 | 密码上方有胶囊选择：**密码登录**（Basic，通用 WebDAV）/ **令牌登录**（Bearer，OpenList 可用）。切到令牌登录会收起账号与密码行、露出令牌输入框 |
| 令牌 | OpenList 管理员 Token（后台「其他设置」里那串）。OpenList 的 WebDAV 认证在 Basic 失败后会回退检查 `Authorization: Bearer <令牌>`，命中即以 admin 身份放行，所以令牌登录不需要账号密码。令牌同样只存服务端，接口只回「是否已设置」 |
| 目录 | 可手动输入，也可点右侧文件夹图标弹窗浏览账号下的目录并选择（支持进入子目录、返回上级、直接选当前目录）；不存在会逐级 `MKCOL` 创建 |
| 频率 + 时间 | 每天或每周（星期几点选胶囊 Tab）+ 备份时间：时、分两列横向排列的竖向滚轮，数字上下滑动选择（0–23 时 / 0–59 分，支持鼠标滚轮 / 触摸 / 点击 / 方向键）；按浏览器时区换算后存成 `UTC 偏移`，Worker 每小时检查一次，到点后一小时内执行 |
| 清理旧备份 | 胶囊 Tab 选择保留 7 / 30 / 90 天或永久；每次上传成功后用 `PROPFIND` 列目录，只删本站 `notes-backup-*.json` 中超期的文件 |

- 调度靠 `wrangler.jsonc` 里每小时一次 cron（`:07`），**是否到点由应用层判断**：过了设定小时就跑（按最近一次计划时刻判断，跨午夜一小时内也会补跑）、成功过就跳过、失败会在下一个整点重试。改时间 / 频率不需要重新部署，但**首次启用 cron 触发器需要重新部署一次**。
- **端口限制**：Cloudflare Worker 出站只能访问标准端口 80 / 443；如果 WebDAV 服务跑在 `:5244` 这类非标准端口，Worker 请求会得到 HTTP 403（并非账号密码错误）。请用反向代理或 Cloudflare Tunnel 把它暴露成 `https://域名/dav/` 后再填。地址走 HTTPS 也能避免 Basic 认证密码明文传输。
- **OpenList 权限**：令牌登录以 admin 身份放行，但仍受该账号自身的「WebDAV 读取 / WebDAV 管理」权限约束；备份要上传 + 删除旧文件，需要勾上 **WebDAV 管理**（以及创建目录或上传、删除等文件系统权限）。
- 手动入口：设置页的「测试连接」（上传测试文件后立即删除）、「立即备份」；也提供了 `POST /api/backup/webdav/prune` 手动清理。
- 不用页面也能配：MCP 的 `configure_webdav_backup` 一句话配好（Agent 侧），例如「帮我把备份配到坚果云，每天 3 点，保留 30 天」。

## 部署

> 逐步说明（含控制台对应操作、API Token 权限、排错表）见 **[DEPLOY.md](DEPLOY.md)**，下面是最短路径。

部署由 **GitHub Actions** 负责，仓库里不放任何真实密钥：`wrangler.jsonc` 的 `database_id` 是占位符 `__D1_DATABASE_ID__`，流水线运行时由 `scripts/prepare-config.js` 用 GitHub 的 Variables 替换。

### 一次性配置（约 5 分钟）

1. **建 D1 库**：控制台 **Storage & Databases → D1** 新建 `notes-db`，或在本地 `npx wrangler d1 create notes-db`，记下 Database ID。
2. **建 API Token**：Cloudflare → My Profile → API Tokens → Create Custom Token，权限给 Account 级的 `Workers Scripts:Edit`、`D1:Edit`、`Account Settings:Read`。
3. **写进 GitHub**：仓库 **Settings → Secrets and variables → Actions**：

| 类型 | 名称 | 值 |
| --- | --- | --- |
| Secret | `CLOUDFLARE_API_TOKEN` | 上一步的 Token |
| Secret | `SESSION_SECRET` | `openssl rand -hex 32` 的输出 |
| Variable | `CLOUDFLARE_ACCOUNT_ID` | 控制台的 32 位账号 ID（URL 里那段） |
| Variable | `D1_DATABASE_ID` | 第 1 步的 Database ID |

4. **手动触发部署**：仓库 **Actions → Deploy to Cloudflare → Run workflow**（选 `main`）。工作流只认手动触发，`push` 不会自动上线 —— 什么时候发布由你决定。流水线依次：`npm ci` → 注入配置并自检 → `wrangler d1 migrations apply DB --remote` → `wrangler deploy` → 把 `SESSION_SECRET` 写入 Worker 密钥。

发布完会得到一个 `https://notes-workers.<你的子域>.workers.dev`，首次打开用 **admin / admin123** 登录，系统会把这份初始凭据写进 D1；登录后立刻进「设置」改成自己的账号密码（页面上会有一条黄色提示，改完自动消失）。

> ⚠️ 如果之前在 Cloudflare 控制台开过 **Workers Builds** 的 Git 自动部署，先去关掉，否则每次提交 Cloudflare 都会自己发一版（不跑迁移），可能覆盖手动发布的结果。

### 本地发布（不走 Actions）

```bash
# macOS / Linux
D1_DATABASE_ID=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx npm run deploy

# Windows PowerShell
$env:D1_DATABASE_ID="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"; npm run deploy
```

`npm run deploy` = 注入 D1 id → 应用远程迁移 → `wrangler deploy`。占位符没替换、密钥缺失或配置不完整时，脚本会直接报错退出，不会发出半成品。

### 本地开发

```bash
npm run dev
```

`dev` 前面挂了 `predev`，启动前会自动把本地库的迁移补齐（首次会自动建库建表），所以不需要再手动建表。本地用 `admin` / `admin123` 登录；`.dev.vars` 里只需要放 `SESSION_SECRET`。

### 数据库变更（D1 Migrations）

结构变更一律走 `migrations/` 目录，Wrangler 会在库里维护 `d1_migrations` 表记录已应用的版本，不会重复执行。

```bash
# 新增变更：编号递增、一条一文件，内容写纯 SQL
# migrations/0002_add_note_source.sql

npm run db:migrate:local      # 应用到本地库
npm run db:migrate:remote     # 应用到远程库（手动触发 Actions 时也会执行）
npm run db:migrations:list    # 看远程还有哪些没应用
```

提交并 push 之后，到 **Actions → Deploy to Cloudflare → Run workflow** 触发一次：它会在部署代码前先跑 `wrangler d1 migrations apply DB --remote`，没有新迁移时会跳过（`No migrations to apply!`），有则按编号顺序执行。

`0001_init.sql` 里的语句带 `IF NOT EXISTS`，所以早期手工执行过 `schema.sql` 的库也能安全跑一次，跑完即被记录为已应用。

### 绑定自己的域名

Cloudflare 面板 → Workers & Pages → 选中 `notes-workers` → Settings → Domains & Routes → Add custom domain。
绑了自定义域名后建议不要再暴露 workers.dev 子域，避免多一个入口。

## 环境变量

| 名称 | 必填 | 说明 |
| --- | --- | --- |
| `SESSION_SECRET` | 建议 | 会话签名密钥，由 Actions 从 GitHub Secrets 写入 Worker。更换它会让所有已登录设备下线 |

构建期变量（只给脚本/CI 用，不进 Worker 运行时）：`D1_DATABASE_ID`、`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`。

## 数据结构

- `nav_groups`：侧边栏分组（`kind = category | tag`）
- `categories`：分类，归属某个分组，带 `icon` 与 `sort`
- `tags`：标签，带 `hue`（色相，决定小圆点和标签底色）
- `auth`：单行凭据表（`username / salt / hash / iterations`），由首次登录或设置页写入
- `app_settings`：键值配置，存备份相关键（`backup_url / backup_user / backup_pass / backup_token / backup_auth_mode / backup_dir / backup_freq / backup_hour / backup_minute / backup_weekday / backup_keep_days / backup_tz_offset / backup_last_*`）与 MCP 初始化标记 `mcp_keys_seeded`
- `mcp_keys`（0006）：多 MCP 密钥，每行一条设备接入凭据（`id / name / key / created_at / last_used_at / last_used_ip`），`key` 唯一；MCP 端点按 `key` 匹配到设备并更新最近使用时间
- `notes`：笔记，`tags` 存 JSON 数组；`excerpt` 和 `word_count` 在写入时由 Worker 生成
- `note_categories`：笔记 ↔ 分类的关联表（一篇笔记可挂多个分类，`sort` 决定展示顺序）。`notes.category_id` 退化为「主分类」= 第一个勾选的分类，只为兼容旧逻辑保留
- `note_tags`（2.0）：笔记 ↔ 标签，从 `notes.tags` JSON 回填、写入时双写；按标签筛选与计数走索引，不再全表 LIKE
- `note_links`（2.0）：按笔记 ID 的有向关联，`UNIQUE(source, target, relation_type)`，`CHECK` 禁自关联；反向关系通过查 `target_note_id` 得到，不重复存两行
- `note_link_refs`（2.0）：正文里出现过的 `[[标题]]` 扫描结果，`resolved_note_id` 为空即「失效引用」
- `notes_fts`（2.0）：FTS5 独立索引表（`note_id/title/body/tags/cats/body_plain`，unicode61），正文写入前做 CJK 逐字切分；`body_plain` 用来生成摘要片段
- `relation_types`（2.1）：关联类型（key / label / reverse_label / builtin / sort），内置 6 种先播种，用户可在「关联笔记 → 管理」里自行增删

以上结构定义在 `migrations/0001_init.sql`（初始迁移），多分类在 `migrations/0003_note_categories.sql`，2.0 的搜索与关联在 `migrations/0004_search_and_links.sql`，关联类型表在 `migrations/0005_relation_types.sql`，多 MCP 密钥表在 `migrations/0006_mcp_keys.sql`（全部 `IF NOT EXISTS` / `INSERT OR IGNORE`，可重复执行），索引一并建在迁移里。

## 接口一览

所有接口都在 `/api/*`，除 `login` 外都需要会话 Cookie。

```
POST   /api/login              { username, password }
GET    /api/me                 { ok, username }
GET    /api/settings           { username, mcp_url, mcp_key, mcp_keys: [{ id, name, key, mcp_url, created_at, last_used_at, last_used_ip }] }
POST   /api/settings           { username, current_password, new_password? }
POST   /api/settings/mcp-key   兼容旧接口：重置最新一条密钥并返回 { mcp_url, mcp_key }
GET    /api/mcp-keys           列出全部 MCP 设备密钥
POST   /api/mcp-keys           { name? } 新建一条设备密钥（空名自动起名，同名拒绝）
POST   /api/mcp-keys/:id/rotate 重置指定设备的密钥（旧地址失效，其他设备不受影响）
DELETE /api/mcp-keys/:id       删除指定设备的密钥
POST   /api/logout
GET    /api/bootstrap          一次性返回 groups / categories / tags / notes
GET    /api/notes
POST   /api/notes              { title, content, category_ids[], tags[], kind, status, pinned }
GET    /api/notes/:id
PATCH  /api/notes/:id
DELETE /api/notes/:id
POST   /api/categories          { name, group_id, icon }
PATCH  /api/categories/:id      { name?, icon? }
DELETE /api/categories/:id      笔记转为未分类
POST   /api/groups              { name, kind }
PATCH  /api/groups/:id          { name }
DELETE /api/groups/:id
POST   /api/tags                { name, hue }
PATCH  /api/tags/:id            { name?, hue? }
DELETE /api/tags/:id
POST   /api/nav/reorder         { type: 'categories'|'tags'|'groups', ids: [] }
POST   /api/nav/reset           清空导航，只重建两个空分组（笔记保留，分类会丢）

GET    /api/search             q / category / tag / type / status / pinned / has_links /
                               from / to / time / sort / cursor / limit   → 结果 + total + nextCursor
GET    /api/notes/:id/links    出边 / 入边 / 失效引用
POST   /api/links              { source, target, relation, label }
DELETE /api/links              ?source=&target=&relation=
GET    /api/relation-types      关联类型（带 used 计数）
POST   /api/relation-types      { label, reverse_label } 新增自定义类型
DELETE /api/relation-types/:key 删除（`related` 禁删；被关联使用中的会返回 in_use）
GET    /api/stats              知识库统计
GET    /api/insights           ?kind=orphans|broken|duplicates|all
GET    /api/tags               标签 / 分类目录（带计数）
POST   /api/admin/reindex      ?what=fts|links|all&offset=&limit=   重建索引（幂等）
POST   /api/admin/links        只重建 [[标题]] → note_links
POST   /api/admin/dedupe       清理重复关联 / 悬挂记录

GET    /api/backup/export      全量表备份，下载 notes-backup-<时间戳>.json
POST   /api/backup/import      { backup: <导出的 JSON> } 覆盖式恢复（重建 FTS）
GET    /api/backup/webdav      当前 WebDAV 配置 + 最近一次备份结果（密码脱敏）
POST   /api/backup/webdav      保存配置（只传要改的字段；缺省沿用；地址自动补全 /dav/）
POST   /api/backup/webdav/test 用当前配置试传一个测试文件
POST   /api/backup/webdav/list 用当前表单的地址/账号/密码或令牌列出 WebDAV 子文件夹（目录选择弹窗用）
POST   /api/backup/webdav/run  立刻备份一次（含按保留天数清理）
POST   /api/backup/webdav/prune 只清理过期备份
```

`GET /api/bootstrap?lean=1`、`GET /api/notes?lean=1` 不返回正文（本站前端用），打开详情时再 `GET /api/notes/:id`。完整参数与返回结构见 **`docs/api-2.0.md`**，MCP 工具见 **`docs/mcp-2.0.md`**，上线步骤见 **`docs/deploy-2.0.md`**。

## 注意事项

- `assets.run_worker_first` 必须为 `true`，否则 `/api/*` 会先被静态资源匹配走。
- `/api/bootstrap` 默认仍返回全部正文（兼容旧客户端）；本站前端已改用 `?lean=1` + 服务端搜索，几万篇也不会把正文全量传到浏览器。
- 删分类不会删笔记（变未分类）；删标签会从所有笔记上摘掉。
- 想调整配色只改 `public/styles.css` 顶部的 CSS 变量即可。
- 改密码后，其他设备已登录的 Cookie 在过期前（30 天）仍然有效；要立刻全部踢下线，换掉 `SESSION_SECRET` 并重新 `wrangler deploy`。
- **初始密码是公开的**（`admin123`），部署完必须第一时间改掉；设置页会一直提示，直到你换掉它。
- 忘记密码时：删掉 `auth` 表那一行（`DELETE FROM auth`），下次登录会用 `admin` / `admin123` 重新初始化。
- MCP 端点只认 URL 里的密钥（或 `Authorization: Bearer`），务必走 HTTPS；每条密钥对应一台设备，密钥一旦贴到别处就等于把写笔记的权限给出去了，记得在设置里重置或删除那一条（不影响其他设备）。
- 备份的 WebDAV 密码 / 令牌以明文存在你自己的 D1 的 `app_settings` 里（单用户库，没有额外的加密层）；不放心可以用网盘的「应用专用密码」，随时可吊销。OpenList 令牌等价于管理员权限，泄露后请到后台「其他设置」重置 Token。
- 自动备份依赖 cron 触发器，`wrangler.jsonc` 已写入 `triggers.crons`，**改了触发器必须重新部署**；本地调试用 `wrangler dev --test-scheduled` 配合 `/__scheduled?cron=7+*+*+*+*` 触发。
- 导入是覆盖式的：会清空现有分组 / 分类 / 标签 / 笔记 / 关联，建议先导出一份；导出文件里含正文，注意存放位置。

## License

Apache-2.0，见 [LICENSE](LICENSE)。
