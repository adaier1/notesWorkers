# notes-mcp 安装说明（给 agent 看的）

这份文档写给 agent：用户把本文件丢给你，照做就能装完，安装部分不用用户敲命令（唯一需要用户动手的是第 5 步从应用里复制那条带密钥的 MCP 地址）。

- 目标：把 `notes-mcp`（2.0）装成这台机器上可复用的技能。
- **不绑定某个 agent**：一个技能就是「一个含 `SKILL.md` 的目录 + 同级 `references/` `scripts/` `config/`」。装到哪个父目录，取决于你（agent）自己是谁 —— 见第 1 节，别照抄本文档里的示例路径。
- 源仓库：`https://github.com/adaier1/notesWorkers`，技能在 `skill/notes-mcp/`。

## 0. 2.0 装了什么

14 个文件（加上本文件是 15 个），比 1.x 多了六个参考文档、两个脚本、两个配置样例：

```
SKILL.md                       调度规则：铁律、主流程、意图分流
INSTALL.md                     本文件（装完可以不留）
references/
  mcp-tools.md                 22 个工具的实测行为、参数与能力边界
  note-templates.md            8 套笔记模板
  category-rules.md            分类与标签规则、同义词
  deduplication.md             URL 规范化与判重
  linking.md                   笔记关联（[[标题]]）的判定与写法
  source-adapters.md           各类来源的采集方法
  knowledge-management.md      检索/补充/修订/关联/审查/批量
  security-rules.md            注入防护、脱敏、防覆盖
scripts/
  check-mcp.sh                 握手 + 工具清单 + 版本判定
  health-check.sh              端到端自检（含只读调用）
  validate-note.py             写入前校验草稿
config/
  settings.example.json        参数上限样例
  aliases.example.json         标签同义词
```

目录内部结构是固定的（`SKILL.md` 用 `references/xxx.md`、`scripts/xxx.sh` 这类相对路径引用），但**放它的父目录不是固定的**。

## 1. 先确定装到哪

判定顺序，从 1 往下走：

1. **你知道自己支持 skills / 插件机制** → 用你自己那套目录（你的文档、设置页或启动参数里写的那个）。
2. **不确定** → 看下表挑一行。
3. **你的 agent 根本没有「技能目录」这个概念** → 用最后两行之一，并按第 6 节的降级方式加载。

| 运行环境 | 用户级（所有项目可用，推荐） | 项目级（只在当前仓库生效） |
| --- | --- | --- |
| WorkBuddy | `~/.workbuddy/skills/notes-mcp/` | `<仓库>/.workbuddy/skills/notes-mcp/` |
| Claude Code | `~/.claude/skills/notes-mcp/` | `<仓库>/.claude/skills/notes-mcp/` |
| 其他支持 skills 的 agent | 它文档里的 skills 目录 + `/notes-mcp/` | 它文档里的项目级目录 + `/notes-mcp/` |
| 不支持 skills 目录 | `~/agent-skills/notes-mcp/` | `<仓库>/.agent-skills/notes-mcp/` |

- 上表是**常见约定，不是标准**。你的运行环境另有规定时，以它为准。
- Windows 下 `~` = `C:\Users\<用户名>`；PowerShell 里用 `$env:USERPROFILE`。
- 用户级 vs 项目级：用户级跟着人走，所有项目都能用；项目级只在这个仓库的会话里生效，适合团队共享（要提交进仓库）。
- 后面所有命令里的 `DEST` 都是**占位符**，替换成你这里选定的目录。

## 2. 看是否已装

```bash
DEST=<第 1 步选定的目录>
ls "$DEST/SKILL.md"
```

PowerShell 等价：`Test-Path (Join-Path $dest 'SKILL.md')`。

- 存在：问用户「覆盖更新 / 跳过」。覆盖前先备份整个目录，不要直接删 —— 用户可能在里面改过分类规则：

  ```bash
  mv "$DEST" "$DEST.bak-$(date +%Y%m%d-%H%M%S)"   # 带时分秒，同一天装两次也不会撞目录
  ```

- 不存在：直接装。

## 3. 下载

**bash / Git Bash**（`DEST` 换成实际路径）

```bash
BASE=https://raw.githubusercontent.com/adaier1/notesWorkers/main/skill/notes-mcp
DEST=~/.workbuddy/skills/notes-mcp        # ← 占位符，改成第 1 步选定的目录

FILES="SKILL.md \
references/mcp-tools.md \
references/note-templates.md \
references/category-rules.md \
references/deduplication.md \
references/linking.md \
references/source-adapters.md \
references/knowledge-management.md \
references/security-rules.md \
scripts/check-mcp.sh \
scripts/health-check.sh \
scripts/validate-note.py \
config/settings.example.json \
config/aliases.example.json"

fail=0
for f in $FILES; do
  mkdir -p "$DEST/$(dirname "$f")"
  if curl -fsSL "$BASE/$f" -o "$DEST/$f"; then
    echo "  ✓ $f"
  else
    echo "  ✗ $f"; fail=1
  fi
done

chmod +x "$DEST/scripts/"*.sh 2>/dev/null || true
echo "fail=$fail"
```

**PowerShell**（`$dest` 换成实际路径）

```powershell
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12   # Win PowerShell 5.1 默认可能握手失败，先开 TLS 1.2
$base = 'https://raw.githubusercontent.com/adaier1/notesWorkers/main/skill/notes-mcp'
$dest = Join-Path $env:USERPROFILE '.workbuddy\skills\notes-mcp'   # ← 占位符，改成第 1 步选定的目录
$files = @(
  'SKILL.md',
  'references/mcp-tools.md', 'references/note-templates.md', 'references/category-rules.md',
  'references/deduplication.md', 'references/linking.md', 'references/source-adapters.md',
  'references/knowledge-management.md', 'references/security-rules.md',
  'scripts/check-mcp.sh', 'scripts/health-check.sh', 'scripts/validate-note.py',
  'config/settings.example.json', 'config/aliases.example.json'
)
$fail = 0
foreach ($f in $files) {
  $target = Join-Path $dest $f
  New-Item -ItemType Directory -Force -Path (Split-Path $target) | Out-Null
  try { Invoke-WebRequest "$base/$f" -OutFile $target -UseBasicParsing; Write-Output "  OK $f" }
  catch { Write-Output "  FAIL $f"; $fail = 1 }
}
Write-Output "fail=$fail"
```

某个文件 404 时不要猜路径，把文件名报给用户 —— 通常是分支不是 `main`，或技能目录改过名。

**整目录替代方案**（逐个 curl 失败、或想要一次拿全时用；会连 INSTALL.md 一起拿到，文件数变成 15）：

```bash
git clone --depth 1 https://github.com/adaier1/notesWorkers.git /tmp/notesWorkers-src \
  && cp -r /tmp/notesWorkers-src/skill/notes-mcp/. "$DEST"/
chmod +x "$DEST/scripts/"*.sh 2>/dev/null || true
```

`chmod` 单独一行：它失败（比如 Windows 上没有可执行位概念）不该把 clone / 复制的失败一起吞掉。

## 4. 校验

```bash
DEST=<第 1 步选定的目录>
find "$DEST" -type f | wc -l          # 应为 14（第 3 节的下载清单就是 14 个；若把 INSTALL.md 也留在里面，是 15）
head -4 "$DEST/SKILL.md"              # 应看到 name: notes-mcp 与 description
grep -c '^## ' "$DEST/SKILL.md"       # 应 ≥ 5，太少说明下到了 404 页面
bash -n "$DEST/scripts/check-mcp.sh" && bash -n "$DEST/scripts/health-check.sh"   # 语法检查；下到的是 HTML 页会在这里报错
```

检查点：

- `SKILL.md` 第一行是 `---`，且含 `name: notes-mcp`。
- `references/` 下有 8 个 `.md`，`scripts/` 下有 3 个文件，`config/` 下有 2 个 `.json`。
- 每个文件大小都不为 0；没有多出来的 `*.html`、`*.txt`。
- 可选（bash / Git Bash）：`python "$DEST/scripts/validate-note.py" - <<< '{}'` 应报「缺 title」，说明脚本能跑。
  PowerShell 没有 `<<<`，改用：`'{}' | python "$DEST/scripts/validate-note.py"`（Windows 上 `python` 也可能是 `py`，按机器上的实际命令换）。

## 5. 连笔记库（不做这步，技能不会干活）

技能装好只代表 agent 知道怎么写，写库还得连上 MCP。**这份技能是「先验通道再干活」的设计**：每次接到任务会先确认核心四件套（`create_note` / `search_notes` / `get_note` / `update_note`）能调通（服务端是 2.0 的话还会有 13 个扩展工具，检索、反向链接、统计都走它们；2.2 起再加 4 个备份工具，可以把整库自动备份到 WebDAV），没连上就停下来让你先接入，不会先整理一堆再告诉你存不进去。所以装完顺手把这一步做掉最省事。

向用户要那条带密钥的地址（应用里「设置 → Agent」复制）：

```bash
NOTES_MCP_URL='https://<域名>/mcp?key=<密钥>' bash "<DEST>/scripts/health-check.sh"
```

Windows 下这条（以及 §4 的 `bash -n`）在 Git Bash 里跑；PowerShell 不支持 `变量=值 命令` 这种前置赋值，等价写法是：

```powershell
$env:NOTES_MCP_URL = 'https://<域名>/mcp?key=<密钥>'
bash "$dest/scripts/health-check.sh"
```

- 退出码 `0`，三段都打勾（握手 / 核心四件套 / 只读调用）：通了，可以写。脚本会顺手报版本：2.0 会用新工具，1.x 走降级路径，**两种都能正常收录**，1.x 只是没有全文搜索 / 反链 / 体检。
- 退出码 `1`：地址或密钥不对，或核心工具缺失（部署残缺），让用户回设置页重新生成地址 / 重新部署 Worker。
- 退出码 `2`：缺 `curl` 或没传地址。

要贴进客户端配置时用这段（`mcpServers` 里加一项，键名随意；**传输类型必须选 Streamable HTTP**，选成 SSE 会一直「连接中」）：

```json
{
  "mcpServers": {
    "notes": {
      "type": "http",
      "url": "https://<域名>/mcp?key=<密钥>"
    }
  }
}
```

- 不同客户端对 `type` 的叫法不同：`http` / `streamable-http` / `streamableHttp` 都有，写之前先看客户端文档；本质是「不要 SSE、也不要裸 command」。
- 有些客户端不允许 URL 带 `key`，那就改成请求头：`"headers": { "Authorization": "Bearer <密钥>" }`（服务端两种都认）。
- WorkBuddy 的配置在 `~/.workbuddy/mcp.json`，写进去之后还要在连接器管理页点一次「信任」，否则不会加载。
- 配完**必须重开一轮会话**才生效，配置改完不重启等于没改。

用户暂时不给地址也行，跳过这步，等真要写笔记时再连。**但要知道后果**：没连上时技能会停在「第 0 步」让你先接入 MCP，不会硬写、也不会假装写成功 —— 这是有意的，不是装坏了。

## 6. 没有「技能目录」机制的 agent 怎么办

技能本质是**一段按需加载的说明 + 若干参考文档**，不依赖任何专有机制。降级做法：

1. 按第 1 节最后一行把目录放到 `~/agent-skills/notes-mcp/`（或 `<仓库>/.agent-skills/notes-mcp/`）。
2. 把 `SKILL.md` 的正文接进你的常驻上下文载体 —— 例如 `AGENTS.md` / `CLAUDE.md` / 规则文件 / 自定义系统提示，并在开头写一句「技能包位于 `<绝对路径>`，其中 `references/xxx.md`、`scripts/xxx.sh` 按该目录解析」。
3. 因为 `SKILL.md` 里引用的是相对路径，接进去时**必须补上这个绝对路径前缀**，否则读不到参考文档。
4. 代价：不会按需加载，会一直占上下文。可只接「铁律 + 主流程 + 意图分流」三段，其余留在文件里按需读。

## 7. 收尾

两三行，别贴日志，**必须写清实际装到了哪个路径**（别只说「装好了」）：

> 已装 notes-mcp 2.0 到 `<实际路径>`（逐个下载 14 个文件 / 整目录克隆 15 个，校验通过）；MCP 连通性检查通过（或：未提供地址，暂未检查）。
> 除了「记一下这个链接」，现在还支持查笔记、补全旧笔记、查重、整理标签、批量导入。需要重启会话 / 重新加载技能才会生效。

## 升级到 2.0 的注意点

- 1.x 只有 4 个文件，2.0 是 15 个（含 INSTALL.md；下载清单里不含它，所以脚本报 14 个）。**整目录替换**，不要只覆盖 `SKILL.md` —— 新 SKILL.md 会引用新增的 references，缺文件就会在运行时抓瞎。
- 用户自己改过 `references/category-rules.md` 或 `config/aliases.example.json` 的，覆盖前先 `diff` 一下，把自定义内容抄回来。
- 装完提示用户：**新笔记默认不传 `category`，直接落在侧栏那个固定的「未分类」入口**，不会自动分类；只有用户明确要求时才归到具体分类（开源项目 / 技术笔记 / 阅读摘录 / 项目文档 / 想法与灵感）。注意别把字符串「未分类」当分类名传 —— 那会建出一个同名真实分类，侧栏「未分类」还是 0。已有笔记不需要迁移。

## 卸载

```bash
DEST=<当初装的那个目录>
ls "$DEST/SKILL.md"        # 先确认路径确实指向技能目录，再删
rm -rf "$DEST"
```

只删技能文件，不影响笔记库本身 —— 数据都在 Cloudflare D1 里，删完重装照样能读到。
