# 纸龙第二、三段的配乐，剪自同一首 Lyria 曲（140 拍），提速到 160 拍，按小节循环。
# 用法：python3 tools/dragon-loops.py 原曲.wav public/audio/music
import subprocess, sys, tempfile
import numpy as np, soundfile as sf, pyloudnorm

R, SPEED, BAR = 48000, 160/140, 4*60/140
def ff(*a): return subprocess.run(['ffmpeg','-v','error','-y',*a], capture_output=True, check=True).stdout
for name, start, bars, loud in (('paper-hook',18.51,30,-16.), ('paper-pillar',90.51,28,-15.4)):
    pre, tail, length = .04, 1.2, bars*BAR/SPEED
    raw = ff('-ss',str(start-pre*SPEED),'-t',str(bars*BAR+(pre+tail)*SPEED+.2),'-i',sys.argv[1],
             '-af',f'aresample={R},rubberband=tempo={SPEED}:transients=mixed:phase=laminar:channels=together','-ac','2','-f','f32le','-')
    x = np.frombuffer(raw, np.float32).reshape(-1,2).astype(float)
    p, n, t = round((pre-.02)*R), round(length*R), round(tail*R)
    loop, rest = x[p:p+n].copy(), x[p+n:p+n+t].copy()
    k = round(.02*R)            # 开头 20 毫秒是起音前的空隙，和末尾的余音交叠，循环处不断气
    loop[:k] *= np.linspace(0,1,k)[:,None]
    fade = np.linspace(1,0,k)[:,None]; loop[:k] += rest[:k]*fade
    loop *= 10**((loud-pyloudnorm.Meter(R).integrated_loudness(loop))/20)
    a = np.abs(loop); loop = np.where(a>.78, np.sign(loop)*(.78+.17*np.tanh((a-.78)/.17)), loop)
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        sf.write(f.name, loop, R, subtype='FLOAT')
        ff('-i',f.name,'-c:a','libvorbis','-q:a','6','-map_metadata','-1','-fflags','+bitexact','-flags:a','+bitexact',f'{sys.argv[2]}/{name}.ogg')
    print(name, round(length,2), '秒')
