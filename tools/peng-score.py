"""大鹏三段配乐。参数：整曲 WAV、VCSL 打击乐目录、输出目录。

一首曲子按小节切成三段循环，同一个主题。先整首过 score-mix.py，再切，三段的声场一致。
每段第一拍叠大鼓、堂鼓、锣和镲，打破一段后砸得下来。
"""
from pathlib import Path
import subprocess
import sys
import tempfile
import numpy as np
import soundfile as sf

song, bank, out = map(Path, sys.argv[1:4])
out.mkdir(exist_ok=True, parents=True)
R = 48000
BEAT, FIRST = .37035, 1.911   # 整曲实测 162 BPM，第一小节的起点
bar = lambda n: FIRST+n*4*BEAT
tick = lambda t: round(R*t)
level = lambda d: 10**(d/20)

with tempfile.TemporaryDirectory() as d:
    whole = Path(d)/'whole.wav'
    subprocess.run([sys.executable,str(Path(__file__).with_name('score-mix.py')),str(song),str(whole)],check=True)
    src = sf.read(whole,always_2d=True)[0]
drums = {k: sf.read(next(bank.glob(k+'*.wav')),always_2d=True) for k in ('BDrumNew','HDrumL','gong','cymbal')}
for k,(a,rate) in drums.items():
    a = np.repeat(a,2,1)[:,:2] if a.shape[1] == 1 else a[:,:2]
    n = round(len(a)*R/rate); a = np.stack([np.interp(np.arange(n)*rate/R,np.arange(len(a)),a[:,c]) for c in (0,1)],1)
    drums[k] = a/np.abs(a).max()

EDGE = .012
def score(name, parts, loud, lift=(), burst=0, gong=-13, tail=0):
    size = sum(tick(bar(b))-tick(bar(a)) for a,b in parts); loop = np.zeros((size,2)); at = 0
    def put(x, i):
        k = np.arange(i,i+len(x))%size; np.add.at(loop,k,x)
    for a,b in parts:
        i, j, e = tick(bar(a)), tick(bar(b)), tick(EDGE)
        x = src[i-e:j].copy(); fade = np.sin(np.linspace(0,np.pi/2,e))[:,None]
        x[:e] *= fade; x[-e:] *= fade[::-1]
        if lift: x *= level(np.interp((np.arange(len(x))-e)/R/(4*BEAT)+a,*zip(*lift)))[:,None]
        put(x,at-e); at += j-i
    if tail:   # 结尾的长音多留一会儿，盖过循环接口
        j = tick(bar(parts[-1][1])); n = tick(tail); e = tick(EDGE); x = src[j-e:j+n].copy()
        x[:e] *= np.sin(np.linspace(0,np.pi/2,e))[:,None]; x[e:] *= np.cos(np.linspace(0,np.pi/2,n))[:,None]; put(x*level(-2),-e)
    for k,db,length in (('BDrumNew',-6,2.4),('HDrumL',-9,1.2),('gong',gong,4),('cymbal',-14,2.6)):
        x = drums[k][:tick(length)]*level(db+burst); h = len(x)//2; x[-h:] *= np.linspace(1,0,h)[:,None]
        put(x,-tick(.05) if k == 'gong' else 0)
    raw = out/(name+'.raw.wav'); sf.write(raw,loop*.5,R,subtype='FLOAT')
    log = subprocess.run(['ffmpeg','-hide_banner','-nostats','-i',str(raw),'-af','ebur128=framelog=quiet','-f','null','-'],capture_output=True,text=True).stderr
    gain = loud-float(log.split('I:')[-1].split('LUFS')[0])
    subprocess.run(['ffmpeg','-v','error','-y','-i',str(raw),'-af',f'volume={gain:.2f}dB,alimiter=limit=0.89:attack=2:release=60:level=false','-c:a','libvorbis','-q:a','6',str(out/(name+'.ogg'))],check=True); raw.unlink()
    print(name,f'{size/R:.2f} 秒')

score('boss-peng',[(0,32)],-15.2,burst=-2)
# 第二段原曲开头轻了 6 分贝，抬起来接住爆点，到后半再还给它自己的起伏。
score('boss-peng-2',[(32,72)],-15.2,lift=((32,4),(39,3.5),(55,2),(60,0)),gong=-17,tail=.8)
# 从升调后的全员主题起，推进的八小节挪到后面，正好推回开头。
score('finalboss',[(80,112),(72,80)],-14.6,burst=2)
