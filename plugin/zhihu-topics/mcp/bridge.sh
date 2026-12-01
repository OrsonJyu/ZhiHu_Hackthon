#!/bin/sh
# 经验选题：本机转发。
# ChatGPT 桌面应用在本机把这个脚本当作连接器（MCP，stdio）启动：每从标准输入读到一行 JSON-RPC，
# 就原样 POST 给「经验选题」的服务器，再把回应写回标准输出。逻辑都在服务器上，这里只转发。
# 为什么要它：12-01 实测，Work 对话只用得上在本机启动的连接器，直接写远程地址的只有 Codex 对话能用。
# 用法：sh bridge.sh <连接器地址>     只依赖系统自带的 sh 和 curl。
PATH="/usr/bin:/bin:$PATH"
URL="$1"
if [ -z "$URL" ]; then echo "用法：sh bridge.sh <连接器地址>" >&2; exit 2; fi

# 请求各跑各的，一个慢的（比如搜知乎）不挡住后面的；写回应时排队，免得两条回应搅在一起
LOCK="${TMPDIR:-/tmp}/jxt-bridge.$$"
trap 'rmdir "$LOCK" 2>/dev/null' EXIT
emit() {
  until mkdir "$LOCK" 2>/dev/null; do sleep 0.05; done
  printf '%s\n' "$1"
  rmdir "$LOCK"
}
# 请求的编号：先在 params 之前找，找不到再取整行里最后一个（编号写在 params 后面的情况）
id_of() {
  found="$(printf '%s' "${1%%\"params\"*}" | grep -oE '"id"[[:space:]]*:[[:space:]]*("[^"]*"|-?[0-9]+)' | head -n 1)"
  [ -n "$found" ] || found="$(printf '%s' "$1" | grep -oE '"id"[[:space:]]*:[[:space:]]*("[^"]*"|-?[0-9]+)' | tail -n 1)"
  printf '%s' "$found" | sed -E 's/^"id"[[:space:]]*:[[:space:]]*//'
}
forward() {
  if reply="$(printf '%s' "$1" | curl -sS --fail --max-time 120 -X POST "$URL" \
      -H 'Content-Type: application/json' -H 'Accept: application/json' --data-binary @- 2>/dev/null)"; then
    # 通知类消息服务器不回内容；有内容时去掉换行，保证一条回应占一行
    if [ -n "$reply" ]; then emit "$(printf '%s' "$reply" | tr -d '\r\n')"; fi
  else
    # 连不上，或者服务器没有正常回应：带编号的请求要给个说法，免得对方一直等
    id="$(id_of "$1")"
    if [ -n "$id" ]; then emit "{\"jsonrpc\":\"2.0\",\"id\":$id,\"error\":{\"code\":-32000,\"message\":\"经验选题的服务器没有正常回应\"}}"; fi
  fi
}

while IFS= read -r line || [ -n "$line" ]; do
  [ -n "$line" ] || continue
  forward "$line" &
done
wait
