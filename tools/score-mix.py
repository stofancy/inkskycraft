"""把生成的整曲做成游戏配乐。参数：整曲 WAV、输出 OGG 或 WAV、[收尾秒数]。

低音居中，两侧抬到左右相关约 .12：铺得开，又不反相，手机并成单声道也不丢声音。
挖浑浊的低中频，给枪声和拾取声让一点位置。不加混响，听不出演奏地点。
"""
import subprocess
import sys
import numpy as np
from scipy.signal import butter, sosfiltfilt

song, out = sys.argv[1:3]
end = float(sys.argv[3]) if len(sys.argv) > 3 else None
R = 48000
level = lambda d: 10**(d/20)
band = lambda a, kind, hz: sosfiltfilt(butter(2,hz,kind,fs=R,output='sos'),a)

raw = subprocess.run(['ffmpeg','-v','error','-i',song,'-ac','2','-ar',str(R),'-f','f32le','-'],capture_output=True,check=True).stdout
x = np.frombuffer(raw,np.float32).reshape(-1,2).astype('float64')
m, s = x.mean(1), band((x[:,0]-x[:,1])/2,'highpass',150)
low = band(m,'lowpass',200); high = m-low
wide = min(level(6),np.sqrt(.88/1.12*(high**2).mean()/(band(s,'highpass',200)**2).mean()))
trim = min(1,wide**-.35)
m, s = low+high*trim, s*wide*trim
clear = lambda a: a+band(a,'bandpass',[230,500])*(level(-3.5)-1)+band(a,'highpass',8000)*(level(2.5)-1)
m, s = clear(m), clear(s)
m += band(m,'bandpass',[1800,4200])*(level(-3)-1)
y = np.stack([m+s,m-s],1)
if end: y = y[:round(end*R)]
k = round(.25*R); y[-k:] *= np.linspace(1,0,k)[:,None]; y *= .6/np.abs(y).max()

pipe = ['ffmpeg','-hide_banner','-nostats','-f','f32le','-ar',str(R),'-ac','2','-i','-']; data = y.astype(np.float32).tobytes()
log = subprocess.run(pipe+['-af','ebur128=framelog=quiet','-f','null','-'],input=data,capture_output=True).stderr.decode()
gain = -15.5-float(log.split('I:')[-1].split('LUFS')[0])
subprocess.run(pipe+['-v','error','-y','-af',f'volume={gain:.2f}dB,alimiter=limit=0.89:attack=2:release=60:level=false',*(['-c:a','pcm_s24le'] if out.endswith('.wav') else ['-c:a','libvorbis','-q:a','6']),out],input=data,check=True)
mono = 10*np.log10((y.mean(1)**2).mean()/(y**2).mean())
print(f'{len(y)/R:.2f} 秒，两侧 {20*np.log10(wide):+.1f} dB，并成单声道 {mono:+.1f} dB')
