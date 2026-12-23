// node tools/paper-foley.mjs [输出目录]。只剪辑游戏已有的实录，音量留给 SoundDirector 控制。
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../public/audio/sfx/organic/',import.meta.url));
const out=process.argv[2] || root;
mkdirSync(out,{recursive:true});

// 每层给出起点（毫秒）、素材、相对电平、播放速度、低切和高切、截取起点和时长（秒）。
function mix(id,length,layers) {
  const sources=[], filters=[];
  for(const [i,[at,name,db,speed,low,high,start=0,duration=4]] of layers.entries()) {
    const key=/_\d$/.test(name)?name:name+'_1';
    sources.push('-threads','1','-i',join(root,key+'.ogg'));
    filters.push('['+i+']atrim='+start+':'+(start+duration)+',asetpts=PTS-STARTPTS,'+
      'asetrate='+Math.round(44100*speed)+',aresample=44100,highpass=f='+low+',lowpass=f='+high+
      ',afade=t=in:d=0.004,areverse,afade=t=in:d=0.053,areverse,volume='+db+'dB,adelay='+at+'[v'+i+']');
  }
  const tracks=layers.map((_,i)=>'[v'+i+']').join('');
  filters.push(tracks+'amix=inputs='+layers.length+':normalize=0,atrim=duration='+length+
    ',afade=t=out:st='+(length-.32)+':d=0.32,alimiter=limit=0.61:attack=4:release=92:level=0:latency=1');
  execFileSync('ffmpeg',['-v','error','-nostdin','-y','-filter_complex_threads','1',...sources,
    '-filter_complex',filters.join(';'),'-ac','1','-ar','44100','-c:a','libvorbis','-q:a','6',
    join(out,'paper_'+id+'_1.ogg')],{stdio:'inherit'});
}

// 断口先响。约 450 ms 后龙首钻出宣纸，鼓、低吼和鬃片掠风按先后叠入。
mix('roar',2.65,[
  [0,'paper_cut_2',-1,.87,570,12700],
  [58,'metamorph_wings',-3,.68,111,2600],
  [334,'roar',1.6,.81,78,4450],
  [398,'thunder_drum',1,.83,62,1170],
  [516,'roar',-6,.96,400,5270,.08,.94],
  [1235,'wingbeat_2',-7,.85,121,5870],
  [1494,'paper_wind',-8,1.08,673,12000],
]);

// 火从喉中推出，三层风声错开，近处纸缘在峰值处拍打。
mix('stream',1.97,[
  [0,'bomb_red',.2,.84,67,2970],
  [0,'paper_open_2',-7,1.26,1190,14300,.01,.19],
  [73,'surf',-2,.63,104,1730],
  [202,'inhale',-5,.87,228,4220,.32,1.06],
  [340,'wingbeat_2',-4,.74,135,1780],
  [537,'paper_wind',-6,1.2,891,7870],
  [999,'surf_2',-7,.82,181,3700],
]);

// 朱印散开，篾架重新绷紧。
mix('fold',1.16,[
  [0,'paper_cut_2',-1,1.07,680,12000],
  [38,'wingbeat',-.8,.81,79,2590],
  [113,'paper_hook',-4,1.31,353,7892,.12,.26],
  [218,'paper_open',-4,.9,226,11000],
  [247,'seal',-5,1,410,3116,.18],
]);

// 最后一折以纸的轻响起，筝和笛各留一段尾音。落在机翼时由实际的护身音接手。
mix('gift',2.16,[
  [0,'paper_open',-3,1.08,289,8400],
  [137,'extend',2,1,162,13600],
  [468,'paper_wind',-10,1.35,793,10554],
  [693,'safe_2',-2,1,231,6109],
  [922,'extend',-7,1,433,8015,.51],
  [1381,'graze_2',-5,.86,395,8460],
]);
