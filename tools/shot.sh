#!/usr/bin/env bash
# 在 Windows 的独立隐藏桌面上用显卡运行本工程并截图，不抢键盘焦点、不挡正在用的窗口。
# 用法：tools/shot.sh <名字> [选项] -- <传给游戏的参数>
#   选项：--res=1920x1080（窗口分辨率） --timeout=60（秒） --real（不锁定 60 帧步长，测性能用）
#         --full（按工程设置全屏运行，测 6K 性能用；默认是指定分辨率的窗口）
#         --exe=<Windows 路径>（改跑导出的 exe 而不是工程）
#         --solo（独占运行：等别的截图跑完再跑，跑的时候别人排队。测性能时用，免得互相抢显卡）
# 例：  tools/shot.sh first -- --scene=play --shots=1,2 --quit=2.5
# 输出：/mnt/c/Users/<Windows 用户名>/AppData/Local/Temp/inksky-slice-cap/<名字>/ 下的 png 与 run.log
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${1:?缺少名字}"; shift
RES="1920x1080"; TIMEOUT=60; REAL=0; EXE=""; FULL=0; LOCK="-s"
while [ $# -gt 0 ]; do
  case "$1" in
    --res=*) RES="${1#--res=}";;
    --timeout=*) TIMEOUT="${1#--timeout=}";;
    --real) REAL=1;;
    --full) FULL=1;;
    --solo) LOCK="-x";;
    --exe=*) EXE="${1#--exe=}";;
    --) shift; break;;
    *) echo "未知选项 $1" >&2; exit 2;;
  esac
  shift
done
# Windows 用户名：没指定就问 Windows 自己。
WINUSER="${WINUSER:-$(cd /mnt/c && /mnt/c/Windows/System32/cmd.exe /c 'echo %USERNAME%' 2>/dev/null | tr -d '\r\n')}"
[ -n "$WINUSER" ] || { echo "取不到 Windows 用户名，请设置环境变量 WINUSER" >&2; exit 2; }
CAP="/mnt/c/Users/$WINUSER/AppData/Local/Temp/inksky-slice-cap"
OUT="$CAP/$NAME"
rm -rf "$OUT"; mkdir -p "$OUT"
# 启动脚本复制到各自的输出目录：几路截图同时跑时不会互相覆盖同一个文件。
cp "$ROOT/tools/win/deskrun.ps1" "$OUT/deskrun.ps1"
GODOT_WIN="$(wslpath -w "${GODOT_WIN_BIN:-$HOME/.local/bin/godot4-win/Godot_v4.8-stable_win64.exe}")"
OUT_WIN="$(wslpath -w "$OUT")"
FIXED=""; [ "$REAL" = 1 ] || FIXED="--fixed-fps 60"
WIN="--win=$RES"; [ "$FULL" = 0 ] || WIN=""
if [ -n "$EXE" ]; then
  CMD="\"$EXE\" --audio-driver Dummy $FIXED --log-file \"$OUT_WIN\\run.log\" -- --out=$OUT_WIN $WIN $*"
else
  CMD="\"$GODOT_WIN\" --path \"$(wslpath -w "$ROOT")\" --audio-driver Dummy $FIXED --log-file \"$OUT_WIN\\run.log\" -- --out=$OUT_WIN $WIN $*"
fi
cd /mnt/c
# 加锁：截图之间互不妨碍（共享），但要给导入、导出和 --solo 让路。先过「闸门」再拿锁；
# 有人在等独占时闸门关着，新的截图排在它后面。
exec 8>"$ROOT/.godot.gate" 9>"$ROOT/.godot.lock"
flock -x 8
flock $LOCK 9
flock -u 8
/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -ExecutionPolicy Bypass \
  -File "$(wslpath -w "$OUT/deskrun.ps1")" -Cmd "$CMD" -TimeoutSec "$TIMEOUT" </dev/null | tr -d '\r' | grep -E '^(pid|exit)=' || true
if [ -f "$OUT/run.log" ]; then
  grep -E 'ERROR|WARNING|SCRIPT ERROR|\[capture\]|Parse Error|at: ' "$OUT/run.log" | grep -v -E 'leaked|ObjectDB' | head -${SHOT_LOG_LINES:-30} || true
fi
ls "$OUT" | tr '\n' ' '; echo
