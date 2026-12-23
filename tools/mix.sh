#!/usr/bin/env bash
# 用引擎的录制模式把一段演示的声音逐帧录下来（不出声、不弹窗）。写法和 tools/shot.sh 相同，多了 --write-movie。
# 用法：tools/mix.sh <名字> [--timeout=300] [--keep-video] -- <传给游戏的参数>
# 例：  tools/mix.sh mix_busy -- --scene=play --god --demo=mix:busy --quit=75
# 输出：截图目录下 <名字>/ 里的 mix.wav（引擎录下的总输出）、tap_*.f32（各条总线，见 scripts/dev/mix_tap.gd）、
#       events.csv、frames.csv、run.log。录像 mix.avi 默认删掉，--keep-video 时留着（640x360）。
# 量数字用 tools/mix_measure.py。
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="${1:?缺少名字}"; shift
case "$NAME" in mix_*) ;; *) echo "名字要用 mix_ 开头" >&2; exit 2;; esac
TIMEOUT=300; KEEP=0; RES="640x360"
while [ $# -gt 0 ]; do
  case "$1" in
    --timeout=*) TIMEOUT="${1#--timeout=}";;
    --keep-video) KEEP=1;;
    --) shift; break;;
    *) echo "未知选项 $1" >&2; exit 2;;
  esac
  shift
done
WINUSER="${WINUSER:-$(cd /mnt/c && /mnt/c/Windows/System32/cmd.exe /c 'echo %USERNAME%' 2>/dev/null | tr -d '\r\n')}"
[ -n "$WINUSER" ] || { echo "取不到 Windows 用户名，请设置环境变量 WINUSER" >&2; exit 2; }
CAP="/mnt/c/Users/$WINUSER/AppData/Local/Temp/inksky-slice-cap"
OUT="$CAP/$NAME"
rm -rf "$OUT"; mkdir -p "$OUT"
cp "$ROOT/tools/win/deskrun.ps1" "$OUT/deskrun.ps1"
GODOT_WIN="$(wslpath -w "${GODOT_WIN_BIN:-$HOME/.local/bin/godot4-win/Godot_v4.8-stable_win64.exe}")"
OUT_WIN="$(wslpath -w "$OUT")"
# 录制模式下引擎强制用不出声的 Dummy 声音驱动，这里再写明一次。
CMD="\"$GODOT_WIN\" --path \"$(wslpath -w "$ROOT")\" --audio-driver Dummy --windowed --resolution $RES --disable-vsync --fixed-fps 60 --write-movie \"$OUT_WIN\\mix.avi\" --log-file \"$OUT_WIN\\run.log\" -- --out=$OUT_WIN --win=$RES $*"
cd /mnt/c
# 和 tools/shot.sh 用同一对锁：可以和截图同时跑，给导入、导出和独占测量让路。
exec 8>"$ROOT/.godot.gate" 9>"$ROOT/.godot.lock"
flock -x 8
flock -s 9
flock -u 8
/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe -NoProfile -ExecutionPolicy Bypass \
  -File "$(wslpath -w "$OUT/deskrun.ps1")" -Cmd "$CMD" -TimeoutSec "$TIMEOUT" </dev/null | tr -d '\r' | grep -E '^(pid|exit)=' || true
flock -u 9
rm -f "$OUT/deskrun.ps1"
if [ -f "$OUT/run.log" ]; then
  grep -E 'ERROR|WARNING|\[mix\]|\[capture\]|Parse Error|at: ' "$OUT/run.log" | grep -v -E 'leaked|ObjectDB' | head -30 || true
fi
"${FFMPEG:-$HOME/.local/bin/ffmpeg}" -v error -y -i "$OUT/mix.avi" -vn -c:a copy "$OUT/mix.wav"
[ "$KEEP" = 1 ] || rm -f "$OUT/mix.avi"
ls "$OUT" | tr '\n' ' '; echo
