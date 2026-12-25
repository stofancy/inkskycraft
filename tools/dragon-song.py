# 纸龙战四段配乐，剪自同一首 Lyria 管弦乐（原速 144 拍），逐段提速，按小节循环，互不拼接别的曲子。
# 用法：python3 tools/dragon-song.py 原曲.wav public/audio/music
import subprocess, sys, tempfile
import numpy as np, soundfile as sf, pyloudnorm

R, BAR = 48000, 4*60/144

def load(speed):
    """整首提速、音高不变，返回立体声和起音包络。"""
    raw = subprocess.run(['ffmpeg','-v','error','-i',sys.argv[1],'-af',
        f'aresample={R},rubberband=tempo={speed}:transients=mixed:phase=laminar:channels=together','-ac','2','-f','f32le','-'],
        capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1,2).astype(float); mono = x.mean(1)
    return x, mono, np.sqrt(np.convolve(mono**2, np.ones(480)/480, 'same'))

def hit(env, around, reach=.12):
    """around 附近起音最陡的一刻。"""
    t = np.arange(round((around-reach)*R), round((around+reach)*R), 48)
    return t[np.argmax([env[i:i+1400].mean()/(env[i-1900:i-200].mean()+1e-4) for i in t])]

# 名字、提速、循环起点、小节数、从哪一下重拍进来（时间都按原曲）、重拍前留多久、响度。
# 开场留 1.48 秒，全奏正好落在龙冲出画卷那一刻（见 paper-battle.ts 的 rouse）。
# 原曲 0:40 到 1:00 变弱，没有剪进来。
for name, speed, start, bars, entry, lead, loud in (
        ('paper',       1.04,   2.09, 20,  10.77, 1.48, -16.2),
        ('paper-hook',  1.07,  60.79, 18,  60.79,  .02, -16.),
        ('paper-pillar',1.10,  90.79, 16,  90.79,  .02, -15.7),
        ('ashes',       1.13, 126.23, 16, 132.10,  .02, -15.4)):
    x, mono, env = load(speed)
    n, s = round(bars*BAR/speed*R), round(start/speed*R)
    # 两遍之间错开几毫秒内对齐波形，接缝处交叠 60 毫秒。
    w = round(.25*R); a = mono[s-w:s+w]
    shifts = range(-240, 241, 4)
    d = max(shifts, key=lambda k: np.dot(a, mono[s+n+k-w:s+n+k+w])/np.linalg.norm(mono[s+n+k-w:s+n+k+w]))
    n += d
    loop = x[s:s+n].copy(); k = round(.06*R); ramp = np.linspace(0, np.pi/2, k)[:,None]
    loop[-k:] = loop[-k:]*np.cos(ramp) + x[s-k:s]*np.sin(ramp)
    e = hit(env, entry/speed); loop = np.roll(loop, -((e-round(lead*R)-s) % n), axis=0)
    loop *= 10**((loud-pyloudnorm.Meter(R).integrated_loudness(loop))/20)
    p = np.abs(loop); loop = np.where(p>.8, np.sign(loop)*(.8+.15*np.tanh((p-.8)/.15)), loop)
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        sf.write(f.name, loop, R, subtype='FLOAT')
        subprocess.run(['ffmpeg','-v','error','-y','-i',f.name,'-c:a','libvorbis','-q:a','6','-map_metadata','-1',
                        '-fflags','+bitexact','-flags:a','+bitexact',f'{sys.argv[2]}/{name}.ogg'], check=True)
    print(name, f'{n/R:.2f} 秒，{144*speed:.0f} 拍，从原曲 {e/R*speed:.2f} 秒进，接缝错位 {d/R*1000:.0f} 毫秒，压到顶的样本 {(p>.8).mean()*100:.2f}%')
