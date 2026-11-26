#!/usr/bin/env bash
# 检查 notes-mcp 是否可用：握手 + 列出工具
#
# 用法：
#   NOTES_MCP_URL='https://xxx.workers.dev/mcp?key=...' bash check-mcp.sh
#   bash check-mcp.sh 'https://xxx.workers.dev/mcp?key=...'
#
# 退出码：0 正常，1 连接或鉴权失败，2 用法/依赖问题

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

init_payload='{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"check-mcp","version":"1"}}}'

if ! INIT=$(curl -sS -m 20 -X POST "$URL" -H 'content-type: application/json' -d "$init_payload" 2>&1); then
  echo "✗ 连接失败，检查地址与网络："
  echo "$INIT"
  exit 1
fi

case "$INIT" in
  *'"error"'*)
    echo "✗ 握手失败（多半是 key 失效）："
    echo "$INIT"
    exit 1
    ;;
esac

echo "✓ 握手成功"

TOOLS=$(curl -sS -m 20 -X POST "$URL" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}')

PY=""
for candidate in python3 python; do
  if command -v "$candidate" >/dev/null 2>&1; then
    PY="$candidate"
    break
  fi
done

if [ -n "$PY" ]; then
  printf '%s' "$TOOLS" | "$PY" -c '
import json, sys
data = json.load(sys.stdin)
tools = data.get("result", {}).get("tools", [])
if not tools:
    print("✗ 没有返回任何工具")
    sys.exit(1)
print("✓ 工具 %d 个：%s" % (len(tools), ", ".join(t["name"] for t in tools)))
'
else
  echo "$TOOLS"
fi
