# 纸龙战四段配乐，剪自同一首带男声战号的 Lyria 曲（170 拍），每段按小节循环，互不拼接别的曲子。
# 用法：python3 tools/dragon-song.py 原曲.wav public/audio/music
import subprocess, sys, tempfile
import numpy as np, soundfile as sf, pyloudnorm
from scipy.signal import resample_poly

R, BAR = 48000, 4*60/170
x, r = sf.read(sys.argv[1])
if r != R: x = resample_poly(x, R, r, axis=0)
mono = x.mean(1)
env = np.sqrt(np.convolve(mono**2, np.ones(480)/480, 'same'))

def hit(around, reach=.12):
    """around 附近起音最陡的一刻。"""
    t = np.arange(round((around-reach)*R), round((around+reach)*R), 48)
    return t[np.argmax([env[i:i+1400].mean()/(env[i-1900:i-200].mean()+1e-4) for i in t])]

# 名字、循环起点、小节数、从哪一下重拍进来、重拍前留多久、响度。
# 开场留 1.48 秒，全奏正好落在龙冲出画卷那一刻（见 paper-battle.ts 的 rouse）。
for name, start, bars, entry, lead, loud in (
        ('paper',        7.03, 20, 14.33, 1.48, -16.2),
        ('paper-hook',  45.28, 28, 45.28,  .02, -16.),
        ('paper-pillar',81.29, 20, 85.68,  .02, -15.7),
        ('ashes',      120.56, 24, 124.8,  .02, -15.4)):
    n, s = round(bars*BAR*R), round(start*R)
    # 两遍之间错开几毫秒内对齐波形，接缝处交叠 60 毫秒。
    w = round(.25*R); a = mono[s-w:s+w]
    shifts = range(-240, 241, 4)
    d = max(shifts, key=lambda k: np.dot(a, mono[s+n+k-w:s+n+k+w])/np.linalg.norm(mono[s+n+k-w:s+n+k+w]))
    n += d
    loop = x[s:s+n].copy(); k = round(.06*R); ramp = np.linspace(0, np.pi/2, k)[:,None]
    loop[-k:] = loop[-k:]*np.cos(ramp) + x[s-k:s]*np.sin(ramp)
    e = hit(entry); loop = np.roll(loop, -((e-round(lead*R)-s) % n), axis=0)
    loop *= 10**((loud-pyloudnorm.Meter(R).integrated_loudness(loop))/20)
    p = np.abs(loop); loop = np.where(p>.8, np.sign(loop)*(.8+.15*np.tanh((p-.8)/.15)), loop)
    with tempfile.NamedTemporaryFile(suffix='.wav') as f:
        sf.write(f.name, loop, R, subtype='FLOAT')
        subprocess.run(['ffmpeg','-v','error','-y','-i',f.name,'-c:a','libvorbis','-q:a','6','-map_metadata','-1',
                        '-fflags','+bitexact','-flags:a','+bitexact',f'{sys.argv[2]}/{name}.ogg'], check=True)
    print(name, f'{n/R:.2f} 秒，从原曲 {e/R:.2f} 秒进，接缝错位 {d/R*1000:.0f} 毫秒，压到顶的样本 {(p>.8).mean()*100:.2f}%')
