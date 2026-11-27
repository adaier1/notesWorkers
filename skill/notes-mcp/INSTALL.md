# notes-mcp 安装说明（给 agent 看）

这份文档写给 agent：用户把本文件的链接丢过来，让你照着做即可完成下载、复制与校验。全程不需要用户手动敲命令。

- 目标：把 `notes-mcp` 技能装到本机用户级技能目录，所有工作区都能用。
- 安装位置：`~/.workbuddy/skills/notes-mcp/`（Windows 即 `C:\Users\<用户名>\.workbuddy\skills\notes-mcp\`）。
- 源文件仓库：`https://github.com/adaier1/notesWorkers`，技能位于 `skill/notes-mcp/`。

## 1. 确认目标目录

先看技能是否已经装过：

```bash
ls ~/.workbuddy/skills/notes-mcp/SKILL.md
```

- 存在：问用户是覆盖更新还是跳过。覆盖前把旧目录改名备份（`mv notes-mcp notes-mcp.bak-$(date +%Y%m%d)`），不要直接删除。
- 不存在：继续下一步。

## 2. 下载技能文件

从仓库 raw 地址逐个下载，保持目录结构（`references/`、`scripts/` 不能平铺到根目录）：

```bash
BASE=https://raw.githubusercontent.com/adaier1/notesWorkers/main/skill/notes-mcp
DEST=~/.workbuddy/skills/notes-mcp

mkdir -p "$DEST/references" "$DEST/scripts"

curl -fsSL "$BASE/SKILL.md"                        -o "$DEST/SKILL.md"
curl -fsSL "$BASE/references/note-templates.md"    -o "$DEST/references/note-templates.md"
curl -fsSL "$BASE/references/mcp-tools.md"         -o "$DEST/references/mcp-tools.md"
curl -fsSL "$BASE/scripts/check-mcp.sh"            -o "$DEST/scripts/check-mcp.sh"

chmod +x "$DEST/scripts/check-mcp.sh" 2>/dev/null || true
```

Windows PowerShell 用等价写法：

```powershell
$base = 'https://raw.githubusercontent.com/adaier1/notesWorkers/main/skill/notes-mcp'
$dest = Join-Path $env:USERPROFILE '.workbuddy\skills\notes-mcp'

New-Item -ItemType Directory -Force -Path "$dest\references","$dest\scripts" | Out-Null
Invoke-WebRequest "$base/SKILL.md"                     -OutFile "$dest\SKILL.md"
Invoke-WebRequest "$base/references/note-templates.md" -OutFile "$dest\references\note-templates.md"
Invoke-WebRequest "$base/references/mcp-tools.md"      -OutFile "$dest\references\mcp-tools.md"
Invoke-WebRequest "$base/scripts/check-mcp.sh"         -OutFile "$dest\scripts\check-mcp.sh"
```

`curl` 返回 404 时不要猜路径，直接把失败的文件名报给用户 —— 通常是仓库分支不是 `main`，或者技能目录被改过名。

## 3. 校验

四个文件齐全、且 `SKILL.md` 的 frontmatter 完整：

```bash
ls -l ~/.workbuddy/skills/notes-mcp/SKILL.md \
      ~/.workbuddy/skills/notes-mcp/references/note-templates.md \
      ~/.workbuddy/skills/notes-mcp/references/mcp-tools.md \
      ~/.workbuddy/skills/notes-mcp/scripts/check-mcp.sh

head -5 ~/.workbuddy/skills/notes-mcp/SKILL.md   # 应能看到 name: notes-mcp 与 description
```

检查点：

- 四个文件大小都不为 0，`SKILL.md` 第一行是 `---`。
- `SKILL.md` 里有 `name: notes-mcp`，没有就是下载到了 404 页面。
- 目录里没有多余的 `*.html`、`*.txt` 之类误存文件。

## 4. 连接笔记库（可选）

技能装好只代表 agent 知道怎么写笔记，写库还得连上 MCP。向用户要那条带密钥的地址（应用里「设置 → MCP 服务」复制），然后跑一次自检：

```bash
NOTES_MCP_URL='https://<域名>/mcp?key=<密钥>' bash ~/.workbuddy/skills/notes-mcp/scripts/check-mcp.sh
```

- 退出码 `0` 且列出 5 个工具（`create_note` / `search_notes` / `get_note` / `update_note` / `list_categories`）：通了。
- 退出码 `1`：地址或密钥不对，让用户回设置页重新生成。
- 退出码 `2`：缺 `curl` 或没传地址。

用户暂时不给地址也没关系，跳过这步，等真正要写笔记时再连。

## 5. 收尾

用两三行告诉用户：

> 已安装 notes-mcp 到 `~/.workbuddy/skills/notes-mcp/`，四个文件校验通过；MCP 地址连通性检查通过（或：未提供地址，暂未检查）。
> 之后说「把这个链接记到笔记里」就会走这套流程。需要重启会话才能加载新技能。

不要复述整份安装日志，也不要把 `SKILL.md` 全文贴出来。

## 卸载

用户要求卸载时，删目录即可（其他技能不受影响）：

```bash
rm -rf ~/.workbuddy/skills/notes-mcp
```
