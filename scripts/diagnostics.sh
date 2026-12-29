#!/usr/bin/env bash
# Checks the runtime, Media Encoder, the connection, the build, the Claude Desktop config and the latest log.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "=== Runtime ==="
echo "node $(node -v 2>/dev/null || echo 'not found')"
echo "pnpm $(pnpm -v 2>/dev/null || echo 'not found (run: corepack enable)')"

echo "=== Media Encoder ==="
APPS=(/Applications/Adobe\ Media Encoder\ */Adobe\ Media Encoder*.app)
if [[ -d "${APPS[0]}" ]]; then printf 'installed: %s\n' "${APPS[@]}"; else echo "not found in /Applications"; fi
if pgrep -f "MacOS/Adobe Media Encoder" >/dev/null; then echo "running"; else echo "not running"; fi

echo "=== Connection ==="
STATUS="$HOME/.media-encoder-mcp/app/status.json"
if [[ ! -f "$STATUS" ]]; then
  echo "never connected. Let your AI client call start_media_encoder."
elif node -e 'process.exit(Date.now() - require("fs").statSync(process.argv[1]).mtimeMs < 15000 ? 0 : 1)' "$STATUS"; then
  echo "connected"
else
  echo "not connected. Close Media Encoder, then let your AI client call start_media_encoder."
fi

echo "=== Server ==="
if [[ -f "$ROOT/dist/index.js" ]]; then node "$ROOT/dist/index.js" --version; else echo "dist/index.js is missing. Run: pnpm build"; fi

echo "=== Claude Desktop config ==="
CFG="$HOME/Library/Application Support/Claude/claude_desktop_config.json"
if grep -q '"media-encoder"' "$CFG" 2>/dev/null; then echo "media-encoder is configured"; else echo "no \"media-encoder\" server entry"; fi

echo "=== Logs ==="
LATEST="$(ls -t "$ROOT"/logs/*.log 2>/dev/null | head -n 1)"
if [[ -n "$LATEST" ]]; then echo "$LATEST"; tail -n 5 "$LATEST"; else echo "no logs yet"; fi
