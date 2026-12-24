"""大鹏三段配乐。参数：乐队版整曲 WAV、VCSL 打击乐目录、输出目录。

一首曲子拆成三段循环：主题亮相、推进后二胡抒情、合唱冲顶。
爆点前收半拍，爆点叠大鼓、堂鼓和锣；尾音绕回开头，循环处不断气。
"""
from pathlib import Path
import subprocess
import sys
import numpy as np
import soundfile as sf
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from scipy.signal import butter, fftconvolve, sosfilt, sosfiltfilt

song, bank, out = map(Path, sys.argv[1:4])
out.mkdir(exist_ok=True, parents=True)
R = 48000
tick = lambda t: round(R*t)
level = lambda d: 10**(d/20)

def read(file, tempo=1):
    chain = f'aresample={R}' + (f',rubberband=tempo={tempo}:transients=mixed:phase=laminar:channels=together' if tempo != 1 else '')
    raw = subprocess.run(['ffmpeg','-v','error','-i',str(file),'-af',chain,'-ac','2','-f','f32le','-'],capture_output=True,check=True).stdout
    return np.frombuffer(raw,np.float32).reshape(-1,2).astype('float64')

def band(a, lo, hi):
    return sosfiltfilt(butter(2,[lo,hi],'bandpass',fs=R,output='sos'),a,axis=0)

# 每一下起音往外顶：短时能量高出长时能量多少，就放大多少。
def punch(a, amount):
    mono = np.abs(a).max(1)
    fast, slow = uniform_filter1d(mono,tick(.004)), uniform_filter1d(mono,tick(.12))
    rise = np.clip(20*np.log10((fast+1e-5)/(slow+1e-5)),0,9)/9
    return a*(10**(amount*uniform_filter1d(maximum_filter1d(rise,tick(.006)),tick(.006))/20))[:,None]

def hall(a, wet):
    rng = np.random.default_rng(7); n = tick(2.8); t = np.arange(n)/R; ir = np.zeros((n,2))
    for lo,hi,rt in ((160,500,2.5),(500,2000,2.2),(2000,6000,1.5),(6000,12000,.8)):
        ir += sosfilt(butter(2,[lo,hi],'bandpass',fs=R,output='sos'),rng.standard_normal((n,2)),axis=0)*(10**(-3*t/rt))[:,None]
    ir *= np.minimum(1,t/.045)[:,None]; ir /= np.sqrt((ir**2).sum(0))
    for _ in range(14):
        at = rng.uniform(.012,.085); ir[tick(at),rng.integers(2)] += rng.choice([-1,1])*.16*np.exp(-at*14)
    ir = np.vstack([np.zeros((tick(.026),2)),ir])
    s = sosfilt(butter(2,170,'highpass',fs=R,output='sos'),a,axis=0); s = s*.8+s[:,::-1]*.2
    w = np.stack([fftconvolve(s[:,c],ir[:,c]) for c in (0,1)],1)
    w *= np.sqrt((a**2).mean()/(w**2).mean())*level(wet)
    w[:len(a)] += a
    return w

drums = {k: read(next(bank.glob(k+'*.wav'))) for k in ('BDrumNew','HDrumL','gong','cymbal')}
drums = {k: v/np.abs(v).max() for k,v in drums.items()}
def hit(a, at, name, db, length):
    x = drums[name][:tick(length)].copy()*level(db)
    x[-tick(length*.5):] *= np.linspace(1,0,tick(length*.5))[:,None]
    i = max(0,tick(at)-tick(.05 if name == 'gong' else .003)); a[i:i+len(x)] += x[:len(a)-i]

# 爆点：先一口气收住，堂鼓滚上来，再大鼓、锣、镲一起砸下去。
def burst(a, d, at, big):
    if at > 1:
        i, j = tick(at-.34), tick(at)
        a[i:j] *= np.interp(np.arange(j-i),[0,tick(.05),j-i-tick(.004),j-i],[1,.12,.06,1])[:,None]
        t, gap = at-1.3, .13
        while t < at-.05: hit(d,t,'HDrumL',-19+9*(t-at+1.3)/1.3,1); t += gap; gap = max(.07,gap*.93)
    n = min(len(a),tick(at+3.2)); k = tick(at)
    a[k:n] *= np.interp(np.arange(n-k),[0,tick(1.2),n-k],[level(2.4+max(0,big)*.7),level(1.5+max(0,big)*.4),1])[:,None]
    hit(d,at,'BDrumNew',-2.5+big,2.7); hit(d,at+.012,'HDrumL',-6+big,1.5); hit(d,at,'gong',-7+big,5); hit(d,at,'cymbal',-12+big,3)

def score(name, parts, bursts, accents, tempo=1, drive=0):
    src = read(song,tempo); spans = []; pieces = []; at = 0
    for s,e in parts:
        s, e = s/tempo, e/tempo
        x = src[tick(s-.012):tick(e)].copy(); x[:tick(.012)] *= np.linspace(0,1,tick(.012))[:,None]; x[-tick(.03):] *= np.linspace(1,0,tick(.03))[:,None]
        spans.append((s,e,at)); pieces.append((at,x)); at += e-s
    size = tick(at); a = np.zeros((size+tick(6),2)); d = np.zeros_like(a)
    for p,x in pieces: i = max(0,tick(p-.012)); a[i:i+len(x)] += x
    place = lambda t: next(o+t/tempo-s for s,e,o in spans if s-.01 <= t/tempo < e)
    a = punch(a,4.5)
    a += band(a,45,110)*level(-5)
    for t,big in bursts: burst(a,d,place(t),big)
    for n,t in enumerate(accents):
        hit(d,place(t),'BDrumNew',-10+drive-(n%2)*1.2,2); 
        if place(t) > .5: hit(d,place(t)-.19,'HDrumL',-17+drive,1)
    x = hall(a,-8.5)[:size+tick(5)]; dd = hall(d,-9)[:size+tick(5)]
    m = min(len(x),len(dd)); x = x[:m]+dd[:m]*.62
    loop = x[:size].copy(); tail = x[size:]; loop[:len(tail)] += tail
    # 只压住少数尖峰，起伏留着。
    raw = out/(name+'.raw.wav'); sf.write(raw,loop*.5,R,subtype='FLOAT')
    probe = subprocess.run(['ffmpeg','-hide_banner','-nostats','-i',str(raw),'-af','ebur128=framelog=quiet','-f','null','-'],capture_output=True,text=True).stderr
    gain = -14.8-float(probe.split('I:')[-1].split('LUFS')[0])
    subprocess.run(['ffmpeg','-v','error','-y','-i',str(raw),'-af',f'volume={gain:.2f}dB,alimiter=limit=0.89:attack=2:release=60:level=false',
        '-c:a','libvorbis','-q:a','6','-ar',str(R),str(out/(name+'.ogg'))],check=True); raw.unlink()
    print(name,f'{at:.2f} 秒，爆点',[round(place(t),2) for t,_ in bursts])

bars = lambda a,b,step: [t for t in GRID[a:b:step]]
# 每一拍在原曲里的时刻，由起音检测得到；速度本来就有快慢，不能按固定拍速推算。
import librosa
y, sr = librosa.load(song,sr=22050); S = np.log1p(30*(lambda s: s/np.percentile(s,99.5))(np.abs(librosa.stft(y,n_fft=1024,hop_length=128))))
flux = np.maximum(0,S[:,2:]-S[:,:-2]).sum(0)
GRID = librosa.beat.beat_track(onset_envelope=flux,sr=sr,hop_length=128,start_bpm=155,tightness=60)[1]*128/sr

if __name__ == '__main__':
    B = GRID
    score('boss-peng',[(B[0],B[160])],[(B[0],0),(B[88],0)],bars(16,88,8)+bars(96,160,8),drive=-2)
    score('boss-peng-2',[(B[88],B[240])],[(B[88],1),(B[165],0)],bars(92,160,4)+bars(180,236,8))
    score('finalboss',[(B[240],B[324]),(B[88],B[160])],[(B[240],7),(B[280],2),(B[88],3)],bars(244,280,4)+bars(284,324,4)+bars(92,160,4),tempo=1.05,drive=1)
