#!/usr/bin/env bash
# notes-mcp 端到端自检：MCP 握手 → 工具清单 → 只读调用（list_categories）
#
# 用法：
#   NOTES_MCP_URL='https://xxx.workers.dev/mcp?key=...' bash health-check.sh
#   bash health-check.sh 'https://xxx.workers.dev/mcp?key=...'
#
# 退出码：0 可用（含 1.x 降级可用），1 MCP 不可用，2 用法或依赖问题

set -u

URL="${1:-${NOTES_MCP_URL:-}}"
if [ -z "$URL" ]; then
  echo "缺少 MCP 地址。用法：NOTES_MCP_URL='https://.../mcp?key=...' bash health-check.sh" >&2
  exit 2
fi

command -v curl >/dev/null 2>&1 || { echo "需要 curl，请先安装。" >&2; exit 2; }

PY=""
for candidate in python3 python py; do
  if command -v "$candidate" >/dev/null 2>&1; then PY="$candidate"; break; fi
done

post() {  # post <json>，失败时返回空串且退出码非 0
  curl -sS -m 20 -X POST "$URL" -H 'content-type: application/json' -d "$1" 2>/dev/null
}

echo "== notes-mcp 自检 =="

# ---- 1. 握手 ----
INIT=$(post '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"health-check","version":"1"}}}')
RC=$?
if [ "$RC" -ne 0 ]; then
  echo "[1/3] ✗ 连不上，检查域名与网络（curl 退出码 $RC）"
  exit 1
fi
case "$INIT" in
  '')
    echo "[1/3] ✗ 没有响应"
    exit 1
    ;;
  *'"error"'*)
    echo "[1/3] ✗ 握手失败（key 失效或地址不对）"
    echo "$INIT"
    exit 1
    ;;
  *'"result"'*) ;;
  *)
    echo "[1/3] ✗ 返回不是 MCP 响应（可能打到了 404 页面或网关错误）"
    echo "$INIT" | head -5
    exit 1
    ;;
esac

if [ -n "$PY" ]; then
  SERVER=$(printf '%s' "$INIT" | "$PY" -c 'import json,sys; d=json.load(sys.stdin); i=d.get("result",{}).get("serverInfo",{}); print(i.get("name","?")+" "+i.get("version",""))' 2>/dev/null || echo "?")
  echo "[1/3] ✓ 握手成功（server: ${SERVER:-?}）"
else
  echo "[1/3] ✓ 握手成功"
fi

# ---- 2. 工具清单 ----
TOOLS=$(post '{"jsonrpc":"2.0","id":2,"method":"tools/list"}')
REQUIRED="create_note search_notes get_note update_note"
NICE="list_categories"

if [ -n "$PY" ]; then
  NAMES=$(printf '%s' "$TOOLS" | "$PY" -c '
import json,sys
try: d=json.load(sys.stdin)
except Exception: sys.exit(1)
for t in d.get("result",{}).get("tools",[]): print(t["name"])
' 2>/dev/null)
  if [ -z "$NAMES" ]; then
    echo "[2/3] ✗ tools/list 为空，服务端可能版本过旧"
    exit 1
  fi
  MISSING=""
  for t in $REQUIRED; do printf '%s\n' "$NAMES" | grep -qx "$t" || MISSING="$MISSING $t"; done
  if [ -n "$MISSING" ]; then
    echo "[2/3] ✗ 缺少核心工具：$MISSING（部署残缺，或连到了别的服务）"
    exit 1
  fi
  echo "[2/3] ✓ 核心四件套齐全（共 $(printf '%s\n' "$NAMES" | wc -l | tr -d ' ') 个工具）：$(printf '%s' "$NAMES" | tr '\n' ' ')"
  for t in $NICE; do printf '%s\n' "$NAMES" | grep -qx "$t" || echo "      · 没有 $t（只在分类 / 整理时用，不阻断）"; done
  if printf '%s\n' "$NAMES" | grep -qx "search_notes_advanced"; then
    echo "       服务端 2.0：全文搜索 / 关联 / 统计可用"
  else
    echo "       服务端 1.x：只有基础工具，新能力不可用"
  fi
  if printf '%s\n' "$NAMES" | grep -qx "configure_webdav_backup"; then
    echo "       备份工具可用（2.2）：可配 WebDAV 自动备份"
  else
    echo "       没有备份工具：自动备份请到网页「设置 → 备份」里配"
  fi
else
  echo "[2/3] · 没装 python，跳过工具校验（原始返回见下）"
  echo "$TOOLS"
fi

# ---- 3. 只读调用：验证 key 与数据库 ----
# 2.0 用 get_knowledge_stats（还能顺手确认关联表可用），1.x 用 list_categories，再退 search_notes
RO_TOOL=""
if [ -n "$PY" ]; then
  for cand in get_knowledge_stats list_categories search_notes; do
    if printf '%s\n' "$NAMES" | grep -qx "$cand"; then RO_TOOL="$cand"; break; fi
  done
fi
[ -n "$RO_TOOL" ] || RO_TOOL="list_categories"

CALL=$(post "{\"jsonrpc\":\"2.0\",\"id\":3,\"method\":\"tools/call\",\"params\":{\"name\":\"$RO_TOOL\",\"arguments\":{}}}")

if [ -n "$PY" ]; then
  OUT=$(printf '%s' "$CALL" | "$PY" -c '
import json,sys
try: d=json.load(sys.stdin)
except Exception: sys.exit(2)
r=d.get("result")
if not r: sys.exit(3)
if r.get("isError"): print("ERR:"+r.get("content",[{}])[0].get("text","?")[:200]); sys.exit(0)
print(r.get("content",[{}])[0].get("text","")[:400])
' 2>/dev/null)
  RC=$?
  case "$RC" in
    0)
      case "$OUT" in
        ERR:*) echo "[3/3] ✗ 工具返回错误：${OUT#ERR:}"; exit 1 ;;
        *) echo "[3/3] ✓ 只读调用通过（$RO_TOOL）"; printf '%s\n' "$OUT" | sed 's/^/      /' ;;
      esac
      ;;
    3) echo "[3/3] ✗ 调用没有 result，协议层可能报错："; echo "$CALL"; exit 1 ;;
    *) echo "[3/3] · 返回无法解析，原样输出："; echo "$CALL" ;;
  esac
else
  echo "[3/3] · 跳过（需要 python 解析）"
fi

echo "== 结论：MCP 可用，可以写入笔记 =="
