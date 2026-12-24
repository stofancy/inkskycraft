"""把生成好的 WAV 编成游戏用的 OGG。同名一组整体对齐到现有录音的响度，换素材不用重调 sfx.ts 的音量。

用法：python3 tools/sound-set.py 素材目录 public/audio/sfx/organic [只编哪几组…]
出招音效转成单声道，左右位置由游戏给；amb_ 开头的环境循环留立体声，响度按 AMB。环境声和运笔循环不收尾，接口才听不出来。
"""
import subprocess, sys
from collections import defaultdict
from pathlib import Path
import numpy as np

RATE, PEAK, AMB = 44100, .8, .026

def read(path, channels):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ar', str(RATE), '-ac', str(channels), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, channels).copy()

def loud(x):
    """150 Hz 以上、最响的八分之一秒。小喇叭上听到的就是这一段。"""
    m = x.mean(1); f = np.fft.rfft(m); f[np.fft.rfftfreq(len(m), 1 / RATE) < 150] = 0
    p = np.fft.irfft(f, len(m)) ** 2; n = min(len(p), RATE // 8)
    return float(np.sqrt(np.convolve(p, np.ones(n) / n, 'valid').max()))

def write(path, x):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', str(x.shape[1]), '-i', '-', '-c:a', 'libvorbis', '-q:a', '5', path], input=x.astype(np.float32).tobytes(), check=True)

src, out, only = Path(sys.argv[1]), Path(sys.argv[2]), set(sys.argv[3:])
groups = defaultdict(list)
for f in sorted(src.glob('*.wav')):
    groups[f.stem if f.stem.startswith('amb_') else f.stem.rsplit('_', 1)[0]].append(f)
for name, files in groups.items():
    if only and name not in only: continue
    amb = name.startswith('amb_')
    new = [read(f, 2 if amb else 1) for f in files]
    if amb: gain = AMB / float(np.sqrt((new[0] ** 2).mean()))
    else:
        old = [loud(read(f, 1)) for f in sorted(out.glob(name + '_[0-9]*.ogg'))]
        # 新素材起音更尖，硬拉到旧响度会压扁。宁可轻一点，留住那一下。
        gain = min(np.median(old) / np.median([loud(x) for x in new]), 1 / max(np.abs(x).max() for x in new))
    for f, x in zip(files, new):
        x *= gain; top = np.abs(x).max()
        if top > PEAK: x = np.tanh(x / PEAK) * PEAK if top < PEAK * 2 else x * PEAK / top
        if not amb and name != 'brush_loop': n = min(len(x), RATE // 100); x[-n:] *= np.linspace(1, 0, n)[:, None]
        write(out / (f.stem + '.ogg'), x)
        print(f'{f.stem:16} {len(x)/RATE:5.2f}s 增益{20*np.log10(gain):+5.1f}dB 峰{top:.2f}')
