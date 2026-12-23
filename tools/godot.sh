#!/usr/bin/env bash
# 在本工程上运行 Linux 版 Godot（无窗口检查用）。加锁，避免多个进程同时写导入缓存。
# 用法：tools/godot.sh --headless --import
#       tools/godot.sh --headless --quit-after 120 res://scenes/ui/title.tscn
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
GODOT="${GODOT_BIN:-$HOME/.local/bin/godot4}"
# 加锁：导入、导出要独占工程（.godot 缓存只能一个人写）。先过「闸门」再等正在跑的截图结束；
# 等的时候闸门关着，新的截图进不来，所以不会被一路接一路的截图一直饿着。
exec 8>"$ROOT/.godot.gate" 9>"$ROOT/.godot.lock"
flock -x 8
flock -x 9
flock -u 8
exec "$GODOT" --path "$ROOT" "$@"
