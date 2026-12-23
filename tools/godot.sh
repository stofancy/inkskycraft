#!/usr/bin/env bash
# 在本工程上运行 Linux 版 Godot（无窗口检查用）。加锁，避免多个进程同时写导入缓存。
# 用法：tools/godot.sh --headless --import
#       tools/godot.sh --headless --quit-after 120 res://scenes/ui/title.tscn
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GODOT="${GODOT_BIN:-$HOME/.local/bin/godot4}"
exec flock "$ROOT/.godot.lock" "$GODOT" --path "$ROOT" "$@"
