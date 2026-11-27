# notes-mcp 安装说明（给 agent 看的）

这份文档写给 agent：用户把本文件丢给你，照着做就能装完。全程不需要用户手动敲命令。

- 目标：把 `notes-mcp`（2.0）装到本机用户级技能目录，所有工作区可用。
- 安装位置：`~/.workbuddy/skills/notes-mcp/`（Windows：`C:\Users\<用户名>\.workbuddy\skills\notes-mcp\`）。
- 源仓库：`https://github.com/adaier1/notesWorkers`，技能在 `skill/notes-mcp/`。

## 0. 2.0 装了什么

13 个文件（加上本文件是 14 个），比 1.x 多了五个参考文档、两个脚本、两个配置样例：

```
SKILL.md                       调度规则：铁律、主流程、意图分流
INSTALL.md                     本文件（装完可以不留）
references/
  mcp-tools.md                 五个工具的实测行为与能力边界
  note-templates.md            8 套笔记模板
  category-rules.md            分类与标签规则、同义词
  deduplication.md             URL 规范化与判重
  source-adapters.md           各类来源的采集方法
  knowledge-management.md      检索/补充/修订/关联/审查/批量
  security-rules.md            注入防护、脱敏、防覆盖
scripts/
  check-mcp.sh                 握手 + 工具清单
  health-check.sh              端到端自检（含只读调用）
  validate-note.py             写入前校验草稿
config/
  settings.example.json        参数上限样例
  aliases.example.json         标签同义词
```

## 1. 看是否已装

```bash
ls ~/.workbuddy/skills/notes-mcp/SKILL.md
```

- 存在：问用户「覆盖更新 / 跳过」。覆盖前先备份整个目录（`mv notes-mcp notes-mcp.bak-$(date +%Y%m%d)`），不要直接删 —— 用户可能在里面改过分类规则。
- 不存在：直接装。

## 2. 下载

**bash / Git Bash**

```bash
BASE=https://raw.githubusercontent.com/adaier1/notesWorkers/main/skill/notes-mcp
DEST=~/.workbuddy/skills/notes-mcp

FILES="SKILL.md \
references/mcp-tools.md \
references/note-templates.md \
references/category-rules.md \
references/deduplication.md \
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

**PowerShell**

```powershell
$base = 'https://raw.githubusercontent.com/adaier1/notesWorkers/main/skill/notes-mcp'
$dest = Join-Path $env:USERPROFILE '.workbuddy\skills\notes-mcp'
$files = @(
  'SKILL.md',
  'references/mcp-tools.md', 'references/note-templates.md', 'references/category-rules.md',
  'references/deduplication.md', 'references/source-adapters.md',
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

## 3. 校验

```bash
DEST=~/.workbuddy/skills/notes-mcp
find "$DEST" -type f | wc -l          # 应为 14（不含 INSTALL.md 时 13）
head -4 "$DEST/SKILL.md"              # 应看到 name: notes-mcp 与 description
grep -c '^## ' "$DEST/SKILL.md"       # 应 ≥ 5，太少说明下到了 404 页面
```

检查点：

- `SKILL.md` 第一行是 `---`，且含 `name: notes-mcp`。
- `references/` 下有 7 个 `.md`，`scripts/` 下有 3 个文件，`config/` 下有 2 个 `.json`。
- 每个文件大小都不为 0；没有多出来的 `*.html`、`*.txt`。
- 可选：`python "$DEST/scripts/validate-note.py" - <<< '{}'` 应报「缺 title」，说明脚本能跑。

## 4. 连笔记库（可选）

技能装好只代表 agent 知道怎么写，写库还得连上 MCP。向用户要那条带密钥的地址（应用里「设置 → MCP 服务」复制）：

```bash
NOTES_MCP_URL='https://<域名>/mcp?key=<密钥>' bash ~/.workbuddy/skills/notes-mcp/scripts/health-check.sh
```

- 退出码 `0`，三段都打勾（握手 / 五个工具 / 只读调用）：通了，可以写。
- 退出码 `1`：地址或密钥不对，让用户回设置页重新生成。
- 退出码 `2`：缺 `curl` 或没传地址。

用户暂时不给地址也行，跳过这步，等真要写笔记时再连。

## 5. 收尾

两三行，别贴日志：

> 已装 notes-mcp 2.0 到 `~/.workbuddy/skills/notes-mcp/`（14 个文件校验通过）；MCP 连通性检查通过（或：未提供地址，暂未检查）。
> 除了「记一下这个链接」，现在还支持查笔记、补全旧笔记、查重、整理标签、批量导入。需要重启会话才会加载新技能。

## 升级到 2.0 的注意点

- 1.x 只有 4 个文件，2.0 是 14 个（含 INSTALL.md）。**整目录替换**，不要只覆盖 `SKILL.md` —— 新 SKILL.md 会引用新增的 references，缺文件就会在运行时抓瞎。
- 用户自己改过 `references/category-rules.md` 或 `config/aliases.example.json` 的，覆盖前先 `diff` 一下，把自定义内容抄回来。
- 装完提示用户：**新笔记默认不传 `category`，直接落在侧栏那个固定的「未分类」入口**，不会自动分类；只有用户明确要求时才归到具体分类（开源项目 / 技术笔记 / 阅读摘录 / 项目文档 / 想法与灵感）。注意别把字符串「未分类」当分类名传 —— 那会建出一个同名真实分类，侧栏「未分类」还是 0。已有笔记不需要迁移。

## 卸载

```bash
rm -rf ~/.workbuddy/skills/notes-mcp
```

不影响笔记库本身，数据都在 Cloudflare D1 里。
