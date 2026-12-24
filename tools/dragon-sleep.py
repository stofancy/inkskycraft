# 纸龙点睛前后的两段声音，都剪自同一首 Lyria 曲的开头：
#   paper-sleep 心跳循环，6 秒三次，玩家不点眼睛就一直响；
#   paper_wake  点上眼后的收气，0.62 秒和 1.12 秒各一声，第二声落在龙吼上。
# 用法：python3 tools/dragon-sleep.py 原曲.wav 仓库目录
import subprocess, sys, tempfile
from pathlib import Path
import numpy as np, soundfile as sf

x, R = sf.read(sys.argv[1], always_2d=True)
repo = Path(sys.argv[2])/'public/audio'
START, LOOP, SEAM = 2.40, 6., .08   # 接口落在两次心跳之间最静的一处
n, q = round(LOOP*R), round(SEAM*R)
a = x[round(START*R):round(START*R)+n+q].copy()
ramp = np.linspace(0, 1, q)[:, None]
loop = a[:n]
loop[:q] = loop[:q]*ramp + a[n:]*(1-ramp)
loop = np.tile(loop, (4, 1))        # 24 秒一轮，少过几次播放器的循环点

BEAT = 8.48                         # 原曲里这一轮心跳的第一声
wake = x[round((BEAT-.62)*R):round((BEAT+.86)*R)].copy()
t = np.arange(len(wake))/R
wake *= np.interp(t, [0, .08, 1.18, 1.48], [0, 1, 1, 0])[:, None]
wake = wake.mean(1, keepdims=True)

def write(data, path, rate, q):
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        sf.write(f.name, data, R, subtype='FLOAT')
        subprocess.run(['ffmpeg','-v','error','-y','-i',f.name,'-ar',str(rate),'-c:a','libvorbis','-q:a',str(q),
                        '-map_metadata','-1','-fflags','+bitexact','-flags:a','+bitexact',str(path)], check=True)
    print(path.name, round(len(data)/R, 2), '秒 峰值', round(float(np.abs(data).max()), 2))

write(loop, repo/'music/paper-sleep.ogg', 48000, 6)
print('转场原始峰值', round(float(np.abs(wake).max()), 3))
write(wake*.86/np.abs(wake).max(), repo/'sfx/organic/paper_wake_1.ogg', 44100, 6)
