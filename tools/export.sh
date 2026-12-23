#!/usr/bin/env bash
# 导出 Windows 版：一个内嵌资源的 exe，旁边放试玩说明、素材来源、字体授权和引擎许可全文。
# 用法：tools/export.sh [输出目录]     默认输出到工程下的 build/win/
# 例：  tools/export.sh "/mnt/c/Users/<Windows 用户名>/Desktop/墨空 切片"
# 需要 Godot 4.8 的 Windows x86_64 导出模板（~/.local/share/godot/export_templates/4.8.stable/）。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PRESET="Windows"
NAME="墨空-Godot切片.exe"
OUT="${1:-$ROOT/build/win}"

mkdir -p "$ROOT/build" "$OUT"
touch "$ROOT/build/.gdignore"   # 让引擎不扫描 build/
OUT="$(cd "$OUT" && pwd)"

# 先导出到临时目录，确认无误再复制过去：导出失败时上一次的包保持原样。
TMP="$(mktemp -d "$ROOT/build/export.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT
mkdir "$TMP/pkg"
LOG="$TMP/godot.log"

fail() {
  cat "$LOG" >&2
  echo "导出失败：$1 引擎输出见上。" >&2
  exit 1
}

# 脚本有语法错误时 Godot 仍然以 0 退出，只在输出里写 ERROR，所以退出码和输出都要看。
run_godot() {
  local code=0
  "$ROOT/tools/godot.sh" --headless "$@" >"$LOG" 2>&1 || code=$?
  if [ "$code" != 0 ] || grep -qE 'ERROR:|Parse Error' "$LOG"; then
    fail "Godot 退出码 $code。"
  fi
}

echo "导入资源"
run_godot --import
echo "导出 $PRESET 版"
run_godot --export-release "$PRESET" "$TMP/pkg/$NAME"
[ -s "$TMP/pkg/$NAME" ] || fail "没有生成 exe。"

# 引擎许可和它带的第三方组件声明：直接向引擎要全文，随包附上。在工程目录之外跑，不碰工程缓存。
echo "生成引擎许可全文"
(cd "${TMPDIR:-/tmp}" && "${GODOT_BIN:-$HOME/.local/bin/godot4}" --headless --script "$ROOT/tools/licenses.gd" -- "$TMP/pkg/GODOT-LICENSES.txt") >"$LOG" 2>&1 || fail "引擎许可全文没有生成。"
[ -s "$TMP/pkg/GODOT-LICENSES.txt" ] || fail "引擎许可全文是空的。"

cp "$ROOT/试玩说明.txt" "$ROOT/CREDITS.md" "$ROOT/assets/fonts/Zhuque-OFL.txt" "$TMP/pkg/"
cp -f "$TMP/pkg/"* "$OUT/"

SIZE="$(stat -c %s "$OUT/$NAME")"
echo "$OUT/$NAME"
echo "大小 $((SIZE / 1048576)) MB（$SIZE 字节）"
