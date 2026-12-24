"""百灯竞渡配乐。参数：整曲 WAV、VCSL 打击乐目录、输出 OGG、[余音分贝]。

中段换轻打法时，音和音之间用细碎的真鼓和更长的厅堂余音连起来；冲刺前滚一把鼓，终点一记收住。
整首放进大音乐厅：生成的曲子左右够宽，但音停得太快，余音按真乐团实录的衰减补足。
"""
from pathlib import Path
import subprocess
import sys
import librosa
import numpy as np
import soundfile as sf
from scipy.ndimage import percentile_filter, uniform_filter1d
from scipy.signal import butter, fftconvolve, sosfilt

song, bank, out = map(Path, sys.argv[1:4])
wet = float(sys.argv[4]) if len(sys.argv) > 4 else -1
R = 48000
tick = lambda t: round(R*t)
level = lambda d: 10**(d/20)

def read(file):
    raw = subprocess.run(['ffmpeg','-v','error','-i',str(file),'-ar',str(R),'-ac','2','-f','f32le','-'],capture_output=True,check=True).stdout
    return np.frombuffer(raw,np.float32).reshape(-1,2).astype('float64')

# 先隔 32 毫秒再起余音，近处的弓弦和鼓点仍然清楚；高音也留得住，听起来开阔不发闷。
def hall(a):
    rng = np.random.default_rng(7); n = tick(3.6); t = np.arange(n)/R; ir = np.zeros((n,2))
    for lo,hi,rt,db in ((180,500,2.6,-2),(500,2000,2.9,0),(2000,6000,2.4,2),(6000,12000,1.5,1)):
        ir += sosfilt(butter(2,[lo,hi],'bandpass',fs=R,output='sos'),rng.standard_normal((n,2))+.6*rng.standard_normal((n,1)),axis=0)/np.sqrt(hi-lo)*level(db)*(10**(-3*t/rt))[:,None]
    ir *= np.minimum(1,t/.05)[:,None]; ir /= np.sqrt((ir**2).sum(0))
    for _ in range(16):
        k = rng.uniform(.01,.09); ir[tick(k),rng.integers(2)] += rng.choice([-1,1])*.13*np.exp(-k*12)
    ir = np.vstack([np.zeros((tick(.032),2)),ir])
    s = sosfilt(butter(2,200,'highpass',fs=R,output='sos'),a,axis=0); s = s*.75+s[:,::-1]*.25
    w = np.stack([fftconvolve(s[:,c],ir[:,c])[:len(a)] for c in (0,1)],1)
    return w*np.sqrt((a**2).mean()/(w**2).mean())

y, sr = librosa.load(song,sr=22050)
S = librosa.power_to_db(librosa.feature.melspectrogram(y=y,sr=sr,n_fft=1024,hop_length=128))
flux = librosa.onset.onset_strength(S=S,sr=sr,hop_length=128)
beat = librosa.beat.beat_track(onset_envelope=flux,sr=sr,hop_length=128,start_bpm=164,tightness=60)[1]*128/sr

a = read(song); a = np.vstack([a,np.zeros((tick(3),2))]); at = np.arange(len(a))/R
near = lambda t: beat[np.abs(beat-t).argmin()]
quiet, sprint = near(44.8), near(67)
finish = next(t for t in librosa.onset.onset_detect(onset_envelope=flux,sr=sr,hop_length=128,units='time')[::-1] if t < len(y)/sr and flux[int(t*sr/128)] > np.percentile(flux,90))
inside = np.interp(at,[quiet-.4,quiet+.3,sprint-.3,sprint+.5],[0,1,1,0])

# 中段音量掉下去的瞬间往上托，再把余音加长加响。
e = np.sqrt(uniform_filter1d((a**2).mean(1),tick(.03)))[::480]+1e-5
want = percentile_filter(e,60,size=81); lift = np.clip(20*np.log10(want/e)-4,0,9)
a *= (10**(np.interp(at,np.arange(len(e))*480/R,uniform_filter1d(lift,3))*inside/20))[:,None]
a += hall(a)*level(wet+inside*1.5)[:,None]

drums = {k: read(next(bank.glob(k+'*.wav'))) for k in ('BDrumNew','HDrumL','RopeSnare','cymbal')}
drums = {k: v/np.abs(v).max() for k,v in drums.items()}
d = np.zeros_like(a); rng = np.random.default_rng(11)
def hit(t, name, db, length, side=0):
    x = drums[name][:tick(length)]*level(db)*[1-side,1+side]
    x[-tick(length*.6):] *= np.linspace(1,0,tick(length*.6))[:,None]
    i = max(0,tick(t)); d[i:i+len(x)] += x[:len(d)-i]

# 轻重跟着旋律的起音走，每一下的力度和落点都略有出入。
loud = lambda t: np.clip(flux[max(0,int((t-.03)*sr/128)):int((t+.04)*sr/128)+1].max(initial=0)/np.percentile(flux,95),0,1)
run = [p+(q-p)*k/4 for p,q in zip(beat,beat[1:]) if quiet <= p < sprint-.05 for k in range(4)]
for n,t in enumerate(run):
    climb = (t-quiet)/(sprint-quiet); force = -27+7*climb**2+6*loud(t)+(2 if n%4 == 0 else 0)+rng.uniform(-1.8,1.8)
    hit(t+rng.normal(0,.005),'HDrumL' if (n+n//16)%3 else 'RopeSnare',force-(4 if (n+n//16)%3 == 0 else 0),.45,rng.uniform(-.35,.35))
for t,db in ((beat[0],-8),(near(22.5),-9),(sprint,-4),(finish,-4)): hit(t,'BDrumNew',db,2.2); hit(t,'cymbal',db-10,2.6)
a += d+hall(d)*level(wet-2)
a = a[:tick(finish+3.4)]; a[-tick(1.2):] *= np.linspace(1,0,tick(1.2))[:,None]**2

raw = out.with_suffix('.raw.wav'); sf.write(raw,a*.5,R,subtype='FLOAT')
probe = subprocess.run(['ffmpeg','-hide_banner','-nostats','-i',str(raw),'-af','ebur128=framelog=quiet','-f','null','-'],capture_output=True,text=True).stderr
gain = -15.5-float(probe.split('I:')[-1].split('LUFS')[0])
subprocess.run(['ffmpeg','-v','error','-y','-i',str(raw),'-af',f'volume={gain:.2f}dB,alimiter=limit=0.89:attack=2:release=60:level=false',
    '-c:a','libvorbis','-q:a','6','-ar',str(R),str(out)],check=True); raw.unlink()
print(out.name,f'{len(a)/R:.2f} 秒，中段 {quiet:.2f}～{sprint:.2f}，终点 {finish:.2f}，拍速 {60/np.median(np.diff(beat)):.0f}')
