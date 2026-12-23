// 纸龙、塔心与雷鼓用同一副卷轴。收放靠两端卷杆移动，露出的字始终等宽。
import { clamp, lerp } from '../core/math';
import type { Writ } from '../game/departure';
import type { World } from '../game/world';
import { artURL } from './images';

let sheet: HTMLImageElement | undefined;
export function handScroll() {
  if (!sheet) {
    sheet = new Image();
    sheet.src = artURL('art/bosses/ch1/register/scroll.png');
  }
  return sheet;
}

function smooth(t:number) {
  t=clamp(t,0,1);
  return t*t*(3-2*t);
}

type Ctx = CanvasRenderingContext2D;

export function drawWrit(c:Ctx, w:World, page:Writ) {
  const sheet=handScroll();
  if (!sheet.naturalWidth) return;
  const {t,kind}=page, motion=w.brush.reducedMotion ? 0 : 1;
  const lift=smooth(t/.25), shut=smooth((t-.72)/.15), pass=smooth((t-.83)/.17);
  const open=smooth((t-.1)/.18)*(1-shut);
  const width=173*open;
  const scale=(.22+.78*lift)*(1-.84*pass);
  const curve=motion*Math.sin(Math.PI*pass);
  const x=lerp(lerp(page.x,450,lift),w.player.x,pass)+curve*(w.player.x<450 ? -81 : 81);
  const y=lerp(lerp(page.y,503,lift),w.player.y,pass)-51*curve;
  const glow=smooth(t/.16)*(1-smooth((t-.71)/.16));
  c.save();
  const shade=c.createRadialGradient(x,y,42,x,y,623);
  shade.addColorStop(0,'rgba(7,13,21,'+.6*glow+')');
  shade.addColorStop(1,'#0b172000');
  c.fillStyle=shade;
  c.fillRect(0,0,900,1200);
  c.translate(x,y);
  c.rotate(motion*(.64*(1-lift)-.57*curve+.017*Math.sin(12*t)));
  c.scale(scale,scale);
  c.globalAlpha=smooth(t/.06)*(1-smooth((pass-.87)/.13));

  // 露出的轴心向后弯曲，打开后纸面落平，两端浮起的卷边仍会反光。
  const strip=(sx:number, sw:number, dx:number, dw:number, stretch=1)=>{
    c.drawImage(sheet,(sx+226)*sheet.width/452,0,sw*sheet.width/452,sheet.height,
      dx,-205*stretch,dw,410*stretch);
  };
  if(width>.1) {
    strip(-width,2*width,-width,2*width);
    c.save();
    c.beginPath(); c.rect(-width,-159,2*width,318); c.clip();
    const edge=c.createLinearGradient(-width,0,width,0);
    edge.addColorStop(0,'#3b221bbb');edge.addColorStop(.14,'#68372110');
    edge.addColorStop(.5,'#ffffc940');edge.addColorStop(.86,'#5a3c0e11');edge.addColorStop(1,'#331a17ae');
    c.fillStyle=edge;c.fillRect(-width,-159,2*width,318);
    const deed=kind==='deed';
    const columns=deed ? ['灯河原契','照册征墨','上供天城'] : ['雷公原签','下城出墨','只为救急'];
    c.textAlign='center'; c.textBaseline='middle';
    for(let i=0;i<3;i++){
      const px=[98,22,-41][i], size=i===0 ? 36 : 45;
      c.fillStyle=i===0 ? '#913d22' : '#211d1c';
      c.font='bold '+size+'px InkskyFangsong,serif';
      for(let j=0;j<4;j++){
        const py=(i===0 ? -74 : -88)+j*(size+7);
        c.fillText(columns[i][j],px,py);
      }
    }
    if (t>.46) {
      c.translate(-110,81);
      c.rotate(-.12);
      const hit=1-smooth((t-.46)/.05);
      c.scale(1+hit*.68,1+hit*.68);
      c.globalAlpha*=1-hit;
      c.fillStyle='#a42d19';
      c.fillRect(-21,-24,42,48);
      c.strokeStyle='#a42d19'; c.lineWidth=2.8; c.strokeRect(-25,-28,50,56);
      c.font='bold 34px InkskyFangsong,serif'; c.fillStyle='#ffecc8';
      c.fillText(deed?'征':'急',0,1);
    }
    c.restore();
  }
  const roll=1+.45*(1-open);
  const span=53*roll;
  strip(-226,53,-width-span+1,span,1+motion*.027*(1-open));
  strip(173,53,width-1,span,1+motion*.027*(1-open));
  c.restore();
}
