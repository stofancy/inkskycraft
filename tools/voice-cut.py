"""把喊话原声剪成游戏里用的配音：掐头去尾、统一响度，首领按各自的身子加厚、加回声。
用法：python3 tools/voice-cut.py 原声目录 输出目录 [编号…]。原声文件名是「编号__说明.wav」，输出同名 .ogg。"""
import subprocess, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np

SR = 44100
# 前缀: (低声叠层的音高倍数, 叠层音量, 混响秒数, 混响音量, 低切Hz)。没列出来的是人，不加料。
BODY = {
    'long': (.67, .32, 1.0, .11, 60), 'que': (.75, .20, .9, .14, 85), 'ta': (.62, .34, 1.5, .15, 55),
    'shen': (.75, .18, 1.5, .18, 80), 'lei': (.67, .30, 1.1, .11, 55), 'kun': (.6, .36, 1.8, .16, 50),
    'peng': (.7, .28, 1.2, .13, 60), 'heng': (.8, .12, 1.5, .18, 90),
}

def read(path, *af):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, *(['-af', ','.join(af)] if af else []), '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<f4').astype(float)

def level(x, n):
    """滑动窗口的均方根。"""
    c = np.cumsum(np.pad(x * x, (n // 2 + 1, n - n // 2 - 1))); return np.sqrt(np.maximum(c[n - 1:] - np.concatenate([[0], c[:-n]]), 0)[-len(x):] / n)

def trim(x):
    """开口零延迟：从第一个够响的地方前 12 毫秒切起。"""
    e = level(x, 441); on = np.flatnonzero(e > e.max() * .035)
    a, b = max(0, on[0] - 530), min(len(x), on[-1] + 2600); y = x[a:b].copy()
    y[:220] *= np.linspace(0, 1, 220); y[-1800:] *= np.linspace(1, 0, 1800)
    return y

def bright(x, db):
    """把咬字那一段（1.6～6kHz）抬起来，压低嗓子之后才听得清字。"""
    f = np.fft.rfft(x); q = np.maximum(np.fft.rfftfreq(len(x), 1 / SR), 1)
    return np.fft.irfft(f * 10 ** (db / 20 * np.exp(-(np.log2(q / 3100) / 1.1) ** 2)), len(x))

def high(x, hz):
    f = np.fft.rfft(x, len(x) + SR // 4); q = np.fft.rfftfreq(len(x) + SR // 4, 1 / SR)
    return np.fft.irfft(f / np.sqrt(1 + (hz / np.maximum(q, 1)) ** 4))[:len(x)]

def loud(x): return level(high(x, 150), min(len(x), SR // 4)).max()

def make(src, out):
    kind = src.stem.split('-')[0]; body = BODY.get(kind) if not src.stem.startswith('grunt') else None
    x = trim(read(src)); x /= np.abs(x).max()
    if body:
        pitch, under, tail, wet, cut = body
        low = read(src, f'rubberband=pitch={pitch}:formant=shifted'); full = read(src); full_peak = np.abs(full).max()
        # 低声和原声对齐：都从原文件里剪同一段。
        e = level(full, 441); on = np.flatnonzero(e > e.max() * .035); a = max(0, on[0] - 530)
        low = low[a:a + len(x)] / full_peak; low = np.pad(low, (0, len(x) - len(low)))
        x = bright(x, 9) + under * low
        m = int(SR * tail); rng = np.random.default_rng(len(src.stem)); t = np.arange(m) / SR
        ir = rng.standard_normal(m) * np.exp(-6.9 * t / tail); ir[:int(.018 * SR)] = 0
        ir = np.convolve(ir, np.ones(7) / 7, 'same'); ir /= np.sqrt((ir ** 2).sum())
        size = len(x) + m; wetx = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)
        x = np.pad(x, (0, m)) + wet * wetx; x = x[:int(len(x) - m * .35)]; x[-6000:] *= np.linspace(1, 0, 6000)
        x = high(x, cut)
    else: x = bright(high(x, 95), 3)
    x *= .30 / loud(x)
    knee, top = .4, .72; over = np.abs(x) - knee
    x = np.where(over < 0, x, np.sign(x) * (knee + (top - knee) * np.tanh(over / (top - knee))))
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '5', out / (src.stem + '.ogg')], input=x.astype('<f4').tobytes(), check=True)
    return len(x) / SR

if __name__ == '__main__':
    src, out, *want = sys.argv[1:]; out = Path(out); out.mkdir(parents=True, exist_ok=True)
    files = [f for f in sorted(Path(src).glob('*.wav')) if not want or f.stem.split('__')[0] in want]
    with ThreadPoolExecutor(6) as ex: secs = list(ex.map(lambda f: make(f, out), files))
    for f, s in zip(files, secs): print(f'{f.stem:28} {s:.2f}s')
