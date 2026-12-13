#!/usr/bin/env bash
# 全屏试玩。保留独立的本机存档，关闭窗口时一起关闭预览。
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules ] || npm ci
npm run build
exec node tools/play.mjs
