#!/usr/bin/env python3
"""量 tools/mix.sh 录下来的一局声音，打印数字表。
用法：tools/mix_measure.py <录音目录> [--sources]（--sources 只量 assets/audio 里的源文件）
说明：
  响度都过 K 计权（ITU-R BS.1770，和 LUFS 同一把尺子）。音效的响度取触发后 0.5 秒内最响的 100 毫秒，
  配乐的响度取同一时刻前后 1.5 秒的平均，两者相减就是「比配乐高多少」。
  起音：从触发那一帧的声音开始处，到该音效包络升到峰值以下 20 / 6 分贝处的毫秒数。"""
import sys, os, glob, re, subprocess, csv
import numpy as np
SR = 48000
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FF = os.environ.get('FFMPEG', os.path.expanduser('~/.local/bin/ffmpeg'))
PAN = {'SFX': 0.0, 'SfxL2': -.35, 'SfxL1': -.175, 'SfxR1': .175, 'SfxR2': .35}
CEIL = float(re.search(r'ceiling_db = (-?[\d.]+)', open(ROOT + '/default_bus_layout.tres').read()).group(1))
db = lambda p: 10 * np.log10(np.maximum(p, 1e-12))
dba = lambda a: 20 * np.log10(np.maximum(a, 1e-9))

def biquad(f, b, a):
    z = np.exp(-2j * np.pi * f / SR)
    return (b[0] + b[1] * z + b[2] * z * z) / (1 + a[0] * z + a[1] * z * z)

def kweight(x):
    n = len(x); m = 1 << int(np.ceil(np.log2(n + SR)))
    f = np.fft.rfftfreq(m, 1 / SR)
    h = biquad(f, (1.53512485958697, -2.69169618940638, 1.19839281085285), (-1.69065929318241, 0.73248077421585)) \
        * biquad(f, (1.0, -2.0, 1.0), (-1.99004745483398, 0.99007225036621))
    return np.fft.irfft(np.fft.rfft(x, m, axis=0) * h[:, None], m, axis=0)[:n].astype(np.float32)

def band(x, lo, hi):
    n = len(x); m = 1 << int(np.ceil(np.log2(n + SR // 4)))
    f = np.fft.rfftfreq(m, 1 / SR); w = ((f >= lo) & (f < hi)).astype(float)
    return np.fft.irfft(np.fft.rfft(x, m, axis=0) * w[:, None], m, axis=0)[:n].astype(np.float32)

class Power:
    """滑动平均功率（两声道相加，和 LUFS 的算法一致），用前缀和。"""
    def __init__(s, x): s.c = np.concatenate([[0.0], np.cumsum((x.astype(np.float64) ** 2).sum(1))]); s.n = len(x)
    def mean(s, a, b):
        a = max(0, int(a)); b = min(s.n, int(b)); return (s.c[b] - s.c[a]) / max(1, b - a)
    def peak(s, a, b, win):
        a = max(0, int(a)); b = min(s.n - win, int(b))
        if b <= a: return 0.0
        i = np.arange(a, b, 48); return ((s.c[i + win] - s.c[i]) / win).max()

def ebur(raw=None, path=None):
    src = ['-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', raw] if raw else ['-i', path]
    e = subprocess.run([FF, '-nostats', '-hide_banner', *src, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    st = [float(v) for v in re.findall(r' S:\s*(-?[\d.]+)', e)]; mo = [float(v) for v in re.findall(r' M:\s*(-?[\d.]+)', e)]
    tail = e[e.rfind('Summary'):]
    g = lambda k: float(re.search(k + r':\s*(-?[\d.]+|-inf)', tail).group(1))
    return dict(I=g('I'), LRA=g('LRA'), TP=g('Peak'), S=[v for v in st if v > -70], M=max(mo) if mo else -99)

def sources():
    print('源文件                 时长   峰值dBFS  M最大LUFS  K响度100ms  95%能量用时  频谱重心Hz  <300Hz  <600Hz  2-5kHz  >5kHz')
    for p in sorted(glob.glob(ROOT + '/assets/audio/sfx/*.ogg')) + sorted(glob.glob(ROOT + '/assets/audio/music/*.ogg')):
        # 引擎把单声道素材原样放进左右两边，这里也照做（ffmpeg 自己转立体声会低 3 分贝）；量瞬时响度前补半秒静音，短声音才量得出。
        ch = 1 if ' mono' in subprocess.run([FF, '-hide_banner', '-i', p], capture_output=True, text=True).stderr else 2
        raw = subprocess.run([FF, '-v', 'error', '-i', p, '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-'], capture_output=True).stdout
        x = np.frombuffer(raw, np.float32).reshape(-1, ch)
        if ch == 1: x = np.repeat(x, 2, axis=1)
        tmp = '/tmp/mix_src_%d.f32' % os.getpid(); np.pad(x, ((0, SR), (0, 0))).tofile(tmp); M = ebur(raw=tmp)['M']; os.remove(tmp)
        e = np.cumsum((x ** 2).sum(1)); t95 = np.searchsorted(e, .95 * e[-1]) / SR
        s = (np.abs(np.fft.rfft(x, axis=0)) ** 2).sum(1); f = np.fft.rfftfreq(len(x), 1 / SR); s /= s.sum()
        k = Power(np.pad(kweight(np.pad(x, ((0, SR // 2), (0, 0)))), ((0, SR), (0, 0))))
        print('%-20s %7.2f %8.1f %9.1f %10.1f %10.2f %11.0f %7.0f%% %6.0f%% %6.0f%% %6.0f%%' % (
            os.path.basename(p)[:-4], len(x) / SR, dba(np.abs(x).max()), M, db(k.peak(0, len(x), 4800)) - .69, t95,
            (s * f).sum(), 100 * s[f < 300].sum(), 100 * s[f < 600].sum(), 100 * s[(f >= 2000) & (f < 5000)].sum(), 100 * s[f >= 5000].sum()))

def main():
    if '--sources' in sys.argv: return sources()
    d = sys.argv[1].rstrip('/')
    load = lambda n: np.fromfile(f'{d}/tap_{n}.f32', np.float32).reshape(-1, 2)
    post, pre, mus, sfx, br = [load(n) for n in ('post', 'pre', 'music', 'sfx', 'brush')]
    ev = [(int(r[0]), int(r[1]), float(r[2]), r[3], r[4] == '1', float(r[5])) for r in csv.reader(open(f'{d}/events.csv'))]
    fr = [r for r in csv.reader(open(f'{d}/frames.csv')) if len(r) >= 9]
    n = len(post)
    # 统计范围：战斗（play 开始到结算）；没有战斗就整段。
    a0 = next((e[0] for e in ev if e[3] == 'state:play'), 0)
    a1 = next((e[0] for e in ev if e[3] in ('state:clear', 'state:over') and e[0] > a0), n)
    print(f'# {os.path.basename(d)}  全长 {n/SR:.1f} 秒，战斗段 {a0/SR:.1f}..{a1/SR:.1f} 秒')
    print('## 整体（ebur128，整段）')
    for nm in ('post', 'pre', 'music', 'sfx', 'brush'):
        r = ebur(raw=f'{d}/tap_{nm}.f32')
        s = r['S'] or [-99]
        print('  %-6s 综合 %6.1f LUFS  短时 %6.1f..%6.1f（10%%～90%%分位 %.1f..%.1f） 瞬时最大 %6.1f  LRA %4.1f  真峰值 %5.1f dBTP' % (
            nm, r['I'], min(s), max(s), np.percentile(s, 10), np.percentile(s, 90), r['M'], r['LRA'], r['TP']))
    # 限幅器
    ceil = 10 ** (CEIL / 20)
    pk = np.abs(pre).max(1); m = n // 48 * 48
    a = pk[:m].reshape(-1, 48).max(1)
    lag = 0
    if pk.max() > 0:
        i = int(np.argmax(pk[SR:n - SR])) + SR; q = pre[i - 6000:i - 1000, 0]
        lag = min(range(0, 400), key=lambda L: np.abs(post[i - 6000 + L:i - 1000 + L, 0] - q).sum())
    po = np.concatenate([post[lag:], np.zeros((lag, 2), np.float32)])
    e0 = Power(pre); e1 = Power(po); idx = np.arange(0, n - 1000, 48)
    p0 = e0.c[idx + 240] - e0.c[idx]; p1 = e1.c[idx + 240] - e1.c[idx]
    gr = np.where(p0 > 1e-5, db(p1) - db(p0), 0.0)
    over = a > ceil; g = (over[1:] & ~over[:-1])
    st = np.flatnonzero(g); st = [v for j, v in enumerate(st) if j == 0 or v - st[j - 1] > 100]
    dur = (a1 - a0) / SR
    # 引擎的限幅器放开后会留下一点点没还回来的增益（最多约 0.5 分贝，下次超限才变），所以从 1 分贝起算。
    print('## 限幅器（延迟 %d 采样）' % lag)
    print('  限幅前峰值 %.1f dBFS；超过上限 %.1f dBFS 的时刻 %d 次（战斗每分钟 %.1f 次）；最多压 %.1f dB；压超过 1 / 2 / 3 dB 的时间占 %.2f%% / %.2f%% / %.2f%%' % (
        dba(pk.max()), CEIL, len(st), len(st) / dur * 60, -gr.min(), 100 * (gr < -1).mean(), 100 * (gr < -2).mean(), 100 * (gr < -3).mean()))
    for v in sorted(st, key=lambda v: -a[v:v + 100].max())[:8]:
        w = slice(max(0, v - 5), v + 100)
        print('    %.2f 秒 超出 %.1f dB，压 %.1f dB；近旁触发：%s' % (v / 1000, dba(a[w].max()) - CEIL, -gr[w].min(), '+'.join(sorted({e[3] for e in ev if e[4] and ':' not in e[3] and 0 <= v * 48 - e[0] < .2 * SR}))))
    # 比例
    kp = {k: Power(kweight(v)) for k, v in (('music', mus), ('sfx', sfx), ('brush', br), ('pre', pre))}
    lk = lambda p: db(p) - .69
    print('## 比例（战斗段平均 K 响度）  配乐 %.1f  音效 %.1f  音效比配乐 %+.1f dB' % (lk(kp['music'].mean(a0, a1)), lk(kp['sfx'].mean(a0, a1)), db(kp['sfx'].mean(a0, a1)) - db(kp['music'].mean(a0, a1))))
    # 各音效
    cues = {}
    for f in glob.glob(f'{d}/tap_cue_*.f32'):
        nm, bus = os.path.basename(f)[8:-4].split('.'); x = np.fromfile(f, np.float32).reshape(-1, 2)[:n]; p = PAN[bus]
        if p:
            lv, rv = min(1, 1 - p), min(1, 1 + p); x = np.stack([x[:, 0] * lv + x[:, 1] * (1 - rv), x[:, 1] * rv + x[:, 0] * (1 - lv)], 1).astype(np.float32)
        y = cues.setdefault(nm, np.zeros((n, 2), np.float32)); y[:len(x)] += x
    print('## 各音效   请求/放出/被间隔吞  K响度(中位 低..高)   比配乐(中位 低..高)   比其余全部声音  峰值dBFS  起音ms(-20dB/-6dB)  2-5k比配乐')
    m25 = Power(band(mus, 2000, 5000))
    for nm in sorted(cues, key=lambda k: -sum(1 for e in ev if e[3] == k)):
        x = cues[nm]; kx = kweight(x); P = Power(kx); R = Power(kweight(pre - x)); B = Power(band(x, 2000, 5000))
        req = [e for e in ev if e[3] == nm]; pl = [e for e in req if e[4]]
        L = []; V = []; O = []; B2 = []; A1 = []; A2 = []; env = np.abs(x).max(1)
        for e in pl:
            t = e[0]; p = P.peak(t, t + SR // 2, 4800)
            if t + 9600 > n: continue
            L.append(lk(p)); V.append(db(p) - db(kp['music'].mean(t - 1.5 * SR, t + 1.5 * SR)))
            O.append(db(p) - db(R.mean(t - 2400, t + 12000)))
            B2.append(db(B.peak(t, t + SR // 2, 4800)) - db(m25.mean(t - 1.5 * SR, t + 1.5 * SR)))
            w = env[t:t + SR // 2]; pkv = w.max(); bef = env[max(0, t - 2400):t]
            if pkv > 0 and (len(bef) == 0 or bef.max() < pkv * .1):
                A1.append(np.argmax(w > pkv * .1) / 48); A2.append(np.argmax(w > pkv * .5) / 48)
        if not L: continue
        q = lambda v: '%6.1f (%5.1f..%5.1f)' % (np.median(v), np.percentile(v, 10), np.percentile(v, 90))
        on = '%4.0f/%4.0f 最晚%4.0f (%d次)' % (np.median(A1), np.median(A2), max(A2), len(A1)) if A1 else '（总叠着，量不出）'
        print('  %-14s %4d/%4d/%4d  %s  %s  %+5.1f  %6.1f  %s  %+5.1f' % (nm, len(req), len(pl), len(req) - len(pl), q(L), q(V), np.median(O), dba(np.abs(x).max()), on, np.median(B2)))
        tt = np.array([e[0] for e in pl]); most = max(((tt >= t) & (tt < t + .5 * SR)).sum() for t in tt)
        span = P.mean(a0, a1)
        print('  %-14s 整局平均 K 响度 %.1f（比配乐 %+.1f），2-5k 平均比配乐 %+.1f；0.5 秒内最多放 %d 次' % ('', lk(span), db(span) - db(kp['music'].mean(a0, a1)), db(B.mean(a0, a1)) - db(m25.mean(a0, a1)), most))
    # 慢镜低通与运笔声
    on = [e[0] for e in ev if e[3] == 'brush_on']; off = [e[0] for e in ev if e[3] == 'brush_off']
    if on:
        hi = Power(band(mus, 2000, 20000)); al = Power(mus); rows = []; kb = kp['brush']
        for s, t in zip(on, off):
            if t - s < .3 * SR: continue
            r = lambda x, y: db(hi.mean(x, y)) - db(al.mean(x, y))
            rows.append((s / SR, (t - s) / SR, db(hi.mean(s - SR, s)), db(hi.mean(s + .2 * SR, t)), db(hi.mean(t + .8 * SR, t + 1.8 * SR)),
                         db(al.mean(s - SR, s)), db(al.mean(s + .2 * SR, t)), lk(kb.peak(s, t, 4800)), db(kb.peak(s, t, 4800)) - db(kp['music'].mean(s, t))))
        print('## 执笔慢镜：配乐 2kHz 以上（dB）前1秒 / 按住0.2秒后 / 松手0.8秒后；配乐整体 前/中；运笔声 K 响度、比当时配乐')
        for r in rows[:12]: print('   %.1f秒 按住%.2f秒  %.1f / %.1f / %.1f   %.1f / %.1f   运笔 %.1f %+.1f' % r)
        rr = np.array(rows); print('   中位：高频下降 %.1f dB，恢复后差 %+.1f dB，配乐整体下降 %.1f dB，运笔 %.1f（比当时配乐 %+.1f）' % (
            np.median(rr[:, 2] - rr[:, 3]), np.median(rr[:, 4] - rr[:, 2]), np.median(rr[:, 5] - rr[:, 6]), np.median(rr[:, 7]), np.median(rr[:, 8])))
    # 毛病
    e = Power(post); q = np.array([e.mean(i, i + 4800) for i in range(0, n - 4800, 4800)]); sil = db(q / 2) < -60
    print('## 毛病检查  直流 %.5f / %.5f；贴顶（|x|>=0.999）采样 %d；低于 -60 dBFS 的 0.1 秒段：%s；相邻采样最大跳变 %.2f' % (
        *post.mean(0), (np.abs(post) >= .999).sum(), ', '.join('%.1f' % (i / 10) for i in np.flatnonzero(sil)[:12]) or '无', np.abs(np.diff(post, axis=0)).max()))

main()
