"""重剪实录配乐。参数为原录音目录、VCSL 打击乐目录、游戏配乐目录与输出目录，后面可以只写要剪的段名。"""
from pathlib import Path
import subprocess
import sys
import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

root, bank, game, out = map(Path, sys.argv[1:5])
out.mkdir(exist_ok=True, parents=True)

R = 44100
def tick(t):
    return round(R*t)

def level(d):
    return 10**(d/20)

def read(file, start=0, length=99):
    sr = sf.info(file).samplerate
    a, _ = sf.read(file, start=round(start*sr), frames=round(length*sr), dtype='float32', always_2d=True)
    return resample_poly(a, R, sr, axis=0) if sr != R else a

def band(a, lo, hi):
    return sosfilt(butter(2, [lo, hi], btype='bandpass', fs=R, output='sos'), a, axis=0).astype('float32')

def fade(a, attack, tail):
    a[:tick(attack)] *= np.linspace(0,1,tick(attack))[:,None]
    a[-tick(tail):] *= np.linspace(1,0,tick(tail))[:,None]
    return a

def shape(a, points):
    times, values = zip(*points)
    a *= np.interp(np.arange(len(a)), list(map(tick,times)), list(map(level,values)))[:,None]

def write(name,a):
    # 瞬态保留，限制少量峰值。保留原乐队呼吸与拍速。
    x = fade(a,.053,1.75)
    over = np.abs(x) > .69
    x[over] = np.sign(x[over])*(.69+.16*np.tanh((np.abs(x[over])-.69)/.16))
    print(name,len(a)/R, 'peak/rms', round(20*np.log10(np.abs(x).max()),2), round(10*np.log10(np.mean(x*x)),2))
    sf.write(out/(name+'.wav'),x,R,subtype='PCM_24')

def place(a, at, b):
    i = tick(at)
    a[i:i+len(b)] += b[:len(a)-i]

drums = {k:read(next(bank.glob(k+'*.wav'))) for k in ['BDrumNew','HDrumL','gong']}
def hits(a, instrument, beats):
    source = drums[instrument]
    duration = {'gong':5.12, 'BDrumNew':2.68, 'HDrumL':1.48}[instrument]
    fragment = source[:tick(duration)].copy()
    fade(fragment,.002,duration*.5)
    fragment /= np.max(np.abs(fragment))
    for at,db in beats:
        place(a, at-(.056 if instrument=='gong' else .004), fragment*level(db))

def opera(a, beats):
    for at,offset,duration,db in beats:
        x = band(read(root/'opera.wav',offset-.075,duration+.075),340,10700)
        place(a, at-.075, fade(x,.055,min(.56,duration*.36))*level(db))

# 原曲 539.36 秒铜管与定音鼓齐入，对应破卷时的第一道光。
def scroll():
    a = band(read(root/'allegro.ogg',537.88,66.34),33,17300)
    a -= .21*band(a,1970,4780)
    shape(a,[(0,-8),(.9,-4.8),(1.48,-1.1),(3,-1.6),(6.3,.8),(10.8,.7),(12,-2.8),
             (19,-1.5),(24,-2.6),(34,-1.2),(43,-1.5),(55,-2.2),(61,-3),(64,-1.5)])
    hits(a,'gong',[(1.48,-11.5),(11.14,-14.2),(21.11,-15),(34.62,-12),(52.76,-15),(60.28,-12)])
    hits(a,'BDrumNew',[(.5,-13.3),(1.48,-8),(3.42,-10.3),(6.12,-9.6),(7.73,-10.1),
                      (11.12,-10),(14.88,-10),(19.31,-11.7),(21.09,-10),(24.16,-12),
                      (30.4,-12),(34.58,-8.8),(37.84,-10.7),(43.54,-12.1),(50.4,-10.1),
                      (53.39,-11),(56.81,-11),(60.28,-10),(63.25,-13)])
    hits(a,'HDrumL',[(.67,-16),(.94,-15),(2.65,-12.2),(3.01,-14.3),(4.34,-12),
                    (4.74,-14.3),(5.25,-13.3),(8.82,-13.3),(9.4,-13),(10.54,-11.3),
                    (10.84,-13),(13.75,-12.6),(15.79,-11.9),(16.87,-13.5),
                    (20.86,-14.5),(23.19,-13),(24.7,-13.5),(26.59,-13),(31.84,-12.6),
                    (33.22,-12.3),(38.98,-12.3),(39.86,-13),(42.66,-11.8),(45.4,-13),
                    (46.49,-14),(48.62,-12),(49.95,-14),(54.05,-14),(58.63,-12)])
    opera(a,[(.38,97.66,3.6,.85),(4.36,16.21,3.55,.4),(10.31,70.02,4.22,2.7),
             (20.89,108.02,7.48,2.5),(29.77,174.82,6.3,1.8),(40.27,60.17,4.86,3.8),
             (46.63,106.33,4.97,2.8),(54.7,155.74,6.5,1.6)])
    write('paper',a*level(-2.54))

# 一道印落下就是一个句读。锣鼓先传令，给琴箫和游戏里实际的印击让出空间。
def edict():
    a = np.zeros((tick(41.2),2),dtype='float32')
    lead = band(read(game/'title.ogg'),65,13000)
    shape(lead,[(0,-8),(2.2,1.6),(5.4,.9),(11,.3),(18,1),(21,.2),(33,1.1),(39,0)])
    place(a,.85,lead)
    hits(a,'gong',[(.32,-9.7),(9,-15),(17.75,-13.5),(28.92,-12.8),(37.72,-12)])
    hits(a,'BDrumNew',[(.26,-9.3),(1.24,-12),(3.46,-11.6),(6.14,-10),(8.84,-10.8),
                       (11.61,-11.7),(16.44,-10),(19,-10.3),(22.48,-12),(26.04,-11.2),
                       (28.96,-11.4),(31.49,-11),(35.76,-11.3),(39,-16)])
    hits(a,'HDrumL',[(.48,-14),(.96,-12.5),(2.72,-15),(4.16,-13),(5.51,-14),(7.16,-13.3),
                     (7.84,-13.5),(12.25,-14),(13.47,-14.4),(14.7,-13.3),(17.65,-14),
                     (21.05,-15),(21.65,-14),(23.26,-14),(24.55,-13.7),(29.8,-13.3),
                     (30.13,-15.5),(30.47,-14.9),(33.43,-12.6),(37.71,-12)])
    opera(a,[(.28,5.57,2.9,-.3),(7.01,162.33,2.07,-2.4),(14.25,76.72,3.07,1),
             (23.57,16.21,3.94,-.8),(29.26,100.66,1.8,-.8),(34.05,70.02,4,-.7)])
    write('edict',a)

# 第二、三段和前后两段取自同一次演奏。提速 6%，音高不变，听起来是同一支队伍越打越急。
FAST = 1.06
def rush(start, end):
    raw = subprocess.run(['ffmpeg','-v','error','-ss',str(start),'-t',str(end-start),'-i',str(root/'allegro.ogg'),
        '-af',f'aresample={R},rubberband=tempo={FAST}:transients=mixed:phase=laminar:channels=together',
        '-ac','2','-f','f32le','-'],capture_output=True,check=True).stdout
    return np.frombuffer(raw,np.float32).reshape(-1,2).copy()

# 几段乐句首尾相接。每段写原录音的起止和各处增益，接口都落在拍上，由锣和大鼓盖住。
def chain(parts, tail):
    span = [(b-a)/FAST for a,b,_ in parts]
    a = np.zeros((tick(sum(span)+tail),2),dtype='float32')
    at, starts = 0., []
    for (s,e,curve),length in zip(parts,span):
        lead = .05 if at else 0
        x = rush(s-lead*FAST,e+tail*FAST)[:tick(length+lead+(tail if s==parts[-1][0] else .06))]
        shape(x,[(lead+(t-s)/FAST,g) for t,g in curve])
        if lead: x[:tick(lead)] *= np.linspace(0,1,tick(lead))[:,None]
        x[-tick(.06):] *= np.linspace(1,0,tick(.06))[:,None]
        place(a,at-lead,x)
        starts.append((at,s))
        at += length
    a = band(a,33,17600)
    a -= .17*band(a,1970,4880)
    return a, [lambda t,o=o,s=s: o+(t-s)/FAST for o,s in starts]

# 大鼓落在乐队的重音上，前面垫两下小鼓催着走。
def drive(a, at, beats, low, pick):
    for i,t in enumerate(beats):
        hits(a,'BDrumNew',[(at(t),low-(i%3)*.7)])
        if i and at(t)-at(beats[i-1])>.9:
            hits(a,'HDrumL',[(at(t)-.36,pick-2.2),(at(t)-.18,pick)])

def finish(name, a, loud):
    write(name,a*level(loud))

# 钩船：弦乐三连音一路追着跑，第二遍锣鼓压上来。
def hook():
    curve = [(146.82,2.5),(149,3.5),(150.5,6.5),(154,5),(156,2.4),(163,1.6),(173,2.2),(181,1.6),(184.5,.8),(185.2,4),(190,2),(191.39,3)]
    a,(one,two) = chain([(146.82,191.39,curve)]*2,1.9)
    accents = [148.63,151.45,153.19,156.20,157.55,160.14,162.10,164.57,166.24,167.95,169.95,171.81,173.77,176.76,178.27,179.79,181.66,183.67,186.03,188.26,190.43]
    drive(a,one,accents,-10.6,-13.8)
    drive(a,two,accents,-8.8,-12)
    hits(a,'BDrumNew',[(.06,-7),(two(146.82),-7)])
    hits(a,'gong',[(.06,-10.5),(one(162.1),-13.5),(one(178.27),-14),(two(146.82),-10),(two(162.1),-12.5),(two(178.27),-12.5)])
    opera(a,[(one(146.82)+.1,16.21,6.1,1.2),(one(157.55),70.02,4.7,2.4),(one(166.24),106.33,3.86,2),(one(173.77),73.78,8.05,2.2),(one(184.16),64.04,4.6,1.8),
             (two(146.82),110.55,6.78,4),(two(156.2),161.99,8.7,3.6),(two(167.95),155.74,6.82,3.8),(two(176.76),174.82,7.3,3.8),(two(186.03),106.33,3.86,3.2)])
    finish('paper-hook',a,-1.9)

# 甩柱：铜管主题反复往上顶，直冲第 381 秒的全奏，再从头压上来。
def pillar():
    curve = [(341.08,3.6),(346,1.4),(348.5,1.6),(349.7,4),(350.2,.6),(351.9,1.6),(353,3.6),(356,2),(368,1.8),(372,2.6),(377.3,3.4),(378.4,1.6),(380.6,0),(391.01,.4)]
    a,(one,two) = chain([(350.20,391.01,[c for c in curve if c[0]>=350.2]),(341.08,391.01,curve)],1.9)
    accents = [351.94,353.89,355.80,357.65,358.64,360.44,362.85,364.00,366.18,367.28,369.21,370.27,372.51,374.41,376.16,378.39,379.93,381.50,382.89,384.25,385.20,386.21,386.92,388.15,389.12,389.89]
    drive(a,one,accents,-9.6,-12.6)
    drive(a,two,[342.95,344.64,346.05,348.19,350.20]+accents,-8.4,-11.4)
    hits(a,'BDrumNew',[(.06,-6.4),(two(341.08),-6.6)])
    hits(a,'gong',[(.06,-9.6),(one(366.18),-12.8),(one(381.5),-11),(two(341.08),-10),(two(350.2),-10.6),(two(366.18),-12.4),(two(381.5),-10)])
    opera(a,[(.1,110.55,6.78,3.8),(one(358.64),161.99,8.7,3.4),(one(369.21),155.74,6.82,3.6),(one(378.39),174.82,7.3,3.8),(one(386.21),64.04,4.6,3),
             (two(341.08),73.78,8.05,3.6),(two(350.2),110.55,6.78,4),(two(358.64),174.82,7.3,3.8),(two(367.28),161.99,8.7,3.8),(two(378.39),155.74,6.82,4),(two(386.21),106.33,3.86,3.6)])
    finish('paper-pillar',a,-3.4)

# 换段：鼓点越滚越密，1.2 秒后一锣砸下，正好是新一段的第一拍。
def turn():
    a = np.zeros((tick(4.3),2),dtype='float32')
    opera(a,[(.12,168.1,1.2,9)])
    shape(a,[(0,-9),(1.15,0),(1.3,-60)])
    t, i, gap = .06, 0, .15
    while t<1.14:
        hits(a,'HDrumL',[(t,-17+9*t/1.2+(i%2)*1.1)])
        gap = max(.062,gap*.93); t += gap; i += 1
    hits(a,'BDrumNew',[(1.2,-3.4)])
    hits(a,'gong',[(1.2,-5.2)])
    write('paper_turn_1',np.tanh(a*1.15)*.74)

# 抢珠：急急风，锣鼓从远到近一路催。
def chase():
    a = np.zeros((tick(3.7),2),dtype='float32')
    opera(a,[(.08,178.2,3.6,9)])
    hits(a,'BDrumNew',[(.02,-7)])
    t, gap = .5, .3
    while t<3:
        hits(a,'HDrumL',[(t,-13+1.4*t)])
        gap = max(.15,gap*.95); t += gap
    shape(a,[(0,-2),(2.4,0),(3,-2),(3.7,-14)])
    write('paper_chase_1',a*level(-3.6))

for piece in sys.argv[5:] or ['scroll','edict','hook','pillar','turn','chase']:
    globals()[piece]()
