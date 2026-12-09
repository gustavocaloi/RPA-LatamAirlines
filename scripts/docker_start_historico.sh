#!/bin/sh
set -eu

export NASAS_USE_CSV=1
export OUTPUT_CSV="${OUTPUT_CSV:-/data/resultado_voos.csv}"
export MCP_HOST=127.0.0.1
export MCP_PORT="${MCP_PORT:-9876}"
export MCP_BACKEND="http://${MCP_HOST}:${MCP_PORT}"

bun /app/mcp-server/src/http-server.ts &
MCP_PID=$!

cleanup() {
  kill "$MCP_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

exec python /app/scripts/servir_historico.py --host 0.0.0.0 --port 8765