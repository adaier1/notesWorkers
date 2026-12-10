#!/usr/bin/env bash
# 检查 notes-mcp 是否可用：握手 → 列工具 → 核对基础工具是否齐全（并识别服务端是 1.x 还是 2.0）
#
# 用法：
#   NOTES_MCP_URL='https://xxx.workers.dev/mcp?key=...' bash check-mcp.sh
#   bash check-mcp.sh 'https://xxx.workers.dev/mcp?key=...'
#
# 退出码：0 可用（含 1.x 降级可用），1 连接/鉴权失败或核心工具缺失，2 用法或依赖问题

set -u

URL="${1:-${NOTES_MCP_URL:-}}"
if [ -z "$URL" ]; then
  echo "缺少 MCP 地址。用法：NOTES_MCP_URL='https://.../mcp?key=...' bash check-mcp.sh" >&2
  exit 2
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "需要 curl，请先安装。" >&2
  exit 2
fi

REQUIRED="create_note search_notes get_note update_note"   # 核心四件套，缺一即不可用
NICE="list_categories"                                      # 分类 / 整理时才用，缺了不阻断

init_payload='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"check-mcp","version":"1"}}}'

if ! INIT=$(curl -sS -m 20 -X POST "$URL" -H 'content-type: application/json' -d "$init_payload" 2>&1); then
  echo "✗ 连接失败，检查地址与网络："
  echo "$INIT"
  exit 1
fi

case "$INIT" in
  *'"error"'*)
    echo "✗ 握手失败（多半是 key 失效或已重置）："
    echo "$INIT"
    echo "→ 回笔记应用「设置 → MCP 服务」重新复制地址。"
    exit 1
    ;;
esac

echo "✓ 握手成功"

TOOLS=$(curl -sS -m 20 -X POST "$URL" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}')

PY=""
for candidate in python3 python py; do
  if command -v "$candidate" >/dev/null 2>&1; then
    PY="$candidate"
    break
  fi
done

if [ -z "$PY" ]; then
  echo "· 没装 python，直接输出原始返回，请人工核对是否含核心四件套 create_note / search_notes / get_note / update_note："
  echo "$TOOLS"
  exit 0
fi

NAMES=$(printf '%s' "$TOOLS" | "$PY" -c '
import json, sys
try:
    data = json.load(sys.stdin)
except Exception:
    sys.exit("PARSE_ERROR")
tools = data.get("result", {}).get("tools", [])
for t in tools:
    print(t["name"])
')

if [ "$NAMES" = "PARSE_ERROR" ]; then
  echo "✗ 返回不是合法 JSON，可能被打到了 404 页面或网关错误："
  echo "$TOOLS"
  exit 1
fi

if [ -z "$NAMES" ]; then
  echo "✗ tools/list 没返回任何工具（服务端版本可能过旧，重新部署 Worker）"
  exit 1
fi

COUNT=$(printf '%s\n' "$NAMES" | wc -l | tr -d ' ')
echo "✓ 工具 ${COUNT} 个：$(printf '%s' "$NAMES" | tr '\n' ' ')"

MISSING=""
for t in $REQUIRED; do
  printf '%s\n' "$NAMES" | grep -qx "$t" || MISSING="$MISSING $t"
done

if [ -n "$MISSING" ]; then
  echo "✗ 缺少核心工具：$MISSING"
  echo "→ 部署残缺或连到了别的 notes 服务，核对地址并重新部署 Worker。"
  exit 1
fi

echo "✓ 核心四件套齐全，可以写笔记"

for t in $NICE; do
  printf '%s\n' "$NAMES" | grep -qx "$t" || echo "· 没有 $t（只在分类 / 整理时用，不阻断）"
done

# 2.0 扩展工具：有就提示能用全文搜索 / 关联维护，没有也不影响写笔记
if printf '%s\n' "$NAMES" | grep -qx "search_notes_advanced"; then
  echo "✓ 服务端 2.0：共 ${COUNT} 个工具（全文搜索、反向链接、统计可用）"
else
  echo "· 服务端 1.x：只有基础工具，检索/关联维护的新接口不可用（升级 Worker 后可用）"
fi

# 2.2 备份工具：有就能配 WebDAV 自动备份，没有就去网页设置里手动配
if printf '%s\n' "$NAMES" | grep -qx "configure_webdav_backup"; then
  echo "✓ 备份工具可用（2.2）：可配 WebDAV 自动备份 / 立即备份 / 清理旧备份"
else
  echo "· 没有备份工具（2.2 才有）：自动备份请到网页「设置 → 备份」里配"
fi
