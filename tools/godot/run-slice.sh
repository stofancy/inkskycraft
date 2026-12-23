#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
GODOT_LINUX="${GODOT_BIN:-$(command -v godot4 || command -v godot || echo "$HOME/.local/bin/godot4")}"

# 优先保留当前交互终端已有的 WSL_INTEROP（Windows Session 1 前台桌面）。
# 仅在非登录/远程 shell 缺失该变量时，优先挑选 SessionId != 0 的前台桌面套接字，绝不落到无窗口的 Session 0。
resolve_wsl_interop() {
  local want_interactive="${1:-1}"
  if [ -n "${WSL_INTEROP:-}" ] && [ -S "$WSL_INTEROP" ]; then
    echo "$WSL_INTEROP"
    return 0
  fi

  local candidates=()
  local sock
  # 按修改时间从新到旧排序，互动桌面会话通常最新且 PID 较大
  while IFS= read -r sock; do
    [ -S "$sock" ] && candidates+=("$sock")
  done < <(ls -t /run/WSL/*_interop 2>/dev/null || true)

  if [ "$want_interactive" = "1" ]; then
    for sock in "${candidates[@]}"; do
      local base
      base="$(basename "$sock")"
      case "$base" in
        1_interop|2_interop|504_interop) continue ;;
      esac
      local sid
      sid="$(cd /mnt/c && timeout 3 env WSL_INTEROP="$sock" /mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -Command '(Get-Process -Id $PID).SessionId' </dev/null 2>/dev/null | tr -d '\r\n' || true)"
      if [ -n "$sid" ] && [ "$sid" != "0" ]; then
        echo "$sock"
        return 0
      fi
    done
  fi

  for sock in "${candidates[@]}"; do
    echo "$sock"
    return 0
  done
  return 1
}

find_win_godot() {
  local kind="${1:-gui}"
  local name="Godot_v4.8-stable_win64.exe"
  [ "$kind" = "console" ] && name="Godot_v4.8-stable_win64_console.exe"
  for p in \
    "/mnt/c/Users/$USER/AppData/Local/Godot4/$name" \
    "$HOME/.local/bin/godot4-win/$name"; do
    if [ -x "$p" ]; then
      echo "$p"
      return 0
    fi
  done
  return 1
}

if [ ! -f "$ROOT/godot/assets/baked/sprites.json" ]; then
  echo "[run-slice] 未检测到烘焙资源，正在运行离线烘焙..."
  node "$ROOT/tools/godot/bake-assets.mjs"
fi

case "${1:-win}" in
  --test)
    exec "$GODOT_LINUX" --headless --path "$ROOT/godot" -- --slice-test
    ;;
  --import)
    exec "$GODOT_LINUX" --headless --path "$ROOT/godot" --import
    ;;
  --win|win)
    shift || true
    WIN_GODOT="$(find_win_godot gui)"
    INTEROP="$(resolve_wsl_interop 1)"
    WIN_PROJ="$(wslpath -w "$ROOT/godot")"
    cd /mnt/c
    exec env WSL_INTEROP="$INTEROP" "$WIN_GODOT" --path "$WIN_PROJ" "$@" </dev/null
    ;;
  --win-shots)
    WIN_GODOT="$(find_win_godot console)"
    INTEROP="$(resolve_wsl_interop 1)"
    WIN_PROJ="$(wslpath -w "$ROOT/godot")"
    OUT_DIR="${2:-$ROOT/.shots/godot-slice}"
    WIN_TMP="/mnt/c/Users/$USER/AppData/Local/Temp/inksky-godot-shots"
    mkdir -p "$OUT_DIR" "$WIN_TMP"
    cd /mnt/c
    for p in 1 2 3; do
      WIN_PNG="$(wslpath -w "$WIN_TMP/phase${p}.png")"
      echo "=== Capturing Phase $p (Windows Vulkan Forward+) ==="
      timeout 45 env WSL_INTEROP="$INTEROP" "$WIN_GODOT" --path "$WIN_PROJ" -- --phase="$p" --screenshot="$WIN_PNG" </dev/null
    done
    cp -f "$WIN_TMP"/phase*.png "$OUT_DIR/"
    echo "[run-slice] Windows 硬件 Vulkan 实拍截图已保存到 $OUT_DIR"
    ;;
  --linux)
    shift || true
    DISPLAY="${DISPLAY:-:0}" exec "$GODOT_LINUX" --path "$ROOT/godot" "$@"
    ;;
  *)
    WIN_GODOT="$(find_win_godot gui || true)"
    if [ -n "$WIN_GODOT" ]; then
      INTEROP="$(resolve_wsl_interop 1)"
      WIN_PROJ="$(wslpath -w "$ROOT/godot")"
      cd /mnt/c
      exec env WSL_INTEROP="$INTEROP" "$WIN_GODOT" --path "$WIN_PROJ" "$@" </dev/null
    else
      DISPLAY="${DISPLAY:-:0}" exec "$GODOT_LINUX" --path "$ROOT/godot" "$@"
    fi
    ;;
esac
