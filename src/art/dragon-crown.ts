// 龙头的眼眶、上吻、下颌和鬃角有各自的厚度。转向时绕颊骨转，须根随上吻走。
import type { Renderer } from '../gl/renderer';
import type { PaperBattle } from '../stages/paper-battle';
import { ease, ivory, relayLight } from './dragon-skin';

function spot(x:number,y:number,w:number,h:number) {
  return Math.max(0,1-(x/w)**2-(y/h)**2);
}

export function crown(r:Renderer,b:PaperBattle,t:number,motion:number) {
  const h=b.head,m=r.relief;
  if(h.dead||h.alpha<=0) return;
  const ash=h.data.curl||0;
  const elapsed=b.age-b.wind;
  const entry=b.releaseT;
  const roar=ease((entry-.23)*7)*ease((.62-entry)*8);
  const jaw=h.frame===2 ? ease(elapsed/.23)*ease((b.warn+b.strike+.06-elapsed)/.24) : 0;
  const fire=Math.max(roar,jaw,b.exposed?.8:0,ash);
  const flare=ease((entry-.106)/.043)*ease((.29-entry)/.095);
  const relay=relayLight(h,t)+flare*1.36, turn=Math.sin(b.bodies[0].angle-h.angle);
  const frontal=h.cosA>.92;
  const side=frontal?1:h.sinA<0?-1:1;
  const angle=h.angle-(frontal?0:side*1.015);
  const scale=frontal?245:273;
  const size=scale*(1+motion*(.015*Math.sin(t*3.2)+.05*fire));
  const cx=frontal?.5:.415, cy=frontal?.46:.506;
  const tilt=turn*.21+.052*motion*Math.sin(3.6*t)+ (frontal?-.57*h.sinA:0);
  const pitch=.085*fire+.049*Math.sin(t*3.3)*motion;
  const ct=Math.cos(tilt),st=Math.sin(tilt),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const dx=h.hitDirX*h.hitShake*.61;
  const base=159, eyes=(.54+.18*Math.sin(t*6.6)+.36*fire+relay)*ease((entry-.093)*34);
  const jawAngle=(.075*Math.sin(t*3.2)*motion+.37*(1-fire)-.05)*side;
  const cj=Math.cos(jawAngle),sj=Math.sin(jawAngle);
  const face=r.atlas.get('pd-scroll-face'),silk=r.atlas.get('pd-silk');
  // 颈部埋入颊骨下方。即便急转，头和第一道箍仍连着。
  m.pose(h.x,h.y,h.angle,1,ivory,h.alpha,h.flash*.22,ash);
  m.grid(r.atlas.get('pd-xuan'),0,14,6,(u,v)=>{
    const a=(u-.5)*Math.PI;
    m.point(.37+v*.09,.32+.36*u,(38+7*v)*Math.sin(a),-85+86*v,86+28*v+38*Math.cos(a));
  });

  m.pose(h.x+dx,h.y,angle,1,h.tint,h.alpha,h.flash*.41,ash);
  m.grid(face,frontal?1:0,34,34,(u,v)=>{
    // 侧面的下颌从颊后铰接。角和额为硬纸，鬃毛末端随气流独立翻动。
    let x=(u-cx)*size*side, y=(v-cy)*size;
    const eye=frontal?spot(Math.abs(u-.5)-.122,v-.44,.065,.048):spot(u-.353,v-.514,.059,.042);
    const seal=frontal?spot(u-.475,v-.3,.041,.066):spot(u-.293,v-.392,.05,.075);
    const mouth=frontal?spot(u-.5,v-.69,.096,.098):spot(u-.282,v-.692,.125,.068);
    const snout=frontal?spot(u-.5,v-.56,.187,.135):spot(u-.162,v-.643,.237,.163);
    const cheek=frontal?spot(u-.5,v-.445,.36,.39):spot(u-.385,v-.455,.33,.36);
    const z=11+cheek*33+snout*26+eye*3-mouth*13+seal*4;
    const lower=frontal?ease((v-.725)*12)*ease((.232-Math.abs(u-.5))*11):
      ease((v+.79*u-.884)*18)*ease((.507-u)*12);
    const hy=(.58-cy)*size, hx=(.434-cx)*size*side;
    if(frontal) y-=lower*size*(.108*(1-fire)+.013*Math.cos(t*3.2));
    else {
      const a=x-hx, c=y-hy;
      x+=lower*(a*(cj-1)-c*sj);
      y+=lower*(c*(cj-1)+a*sj);
    }
    const tail=frontal?ease((Math.abs(u-.5)-.18)*3.4):ease((u-.51)*2.12);
    const flutter=motion*tail*Math.sin(6*t+v*15-7*u);
    const bank=z*ct-x*st;
    const X=x*ct+(z-16)*st+side*(flutter*6+tail*fire*10);
    const Y=y*cp-bank*sp+flutter*8;
    const light=eye*eyes+seal*(.1+.49*fire+1.6*relay)+mouth*fire*.34+ash*1.9;
    m.point(u,v,X,Y,base+y*sp+bank*cp+flutter*7,light,light*.49,light*.067);
  });

  // 须尖比龙首慢半拍。两条须一近一远，向外翻过再顺风飘回去。
  for(const d of [-1,1]) {
    const rootX=frontal?d*.117:((d===1?.175:.053)-cx)*side;
    const rootY=(frontal?.563:.663)-cy;
    const x=rootX*size*ct+18*st, y=rootY*size*cp-36*sp;
    const a=frontal?0:side*1.015, cs=Math.cos(a), sn=Math.sin(a);
    m.pose(h.x+dx,h.y,angle,1,ivory,h.alpha,0,ash);
    m.grid(silk,0,3,36,(u,v)=>{
      const k=ease(v*3);
      const sway=motion*v*Math.sin(5.1*t-v*7.3+d);
      const width=(u-.5)*(6.2-5.9*v), curve=ease(v*3.9)*1.59;
      const spread=d*(size*(.48+.08*fire)*(1-(1-v)**4)+16*v*Math.sin(10*v)+9*sway)+width*Math.sin(curve);
      const flow=322*v*(1-v)**5-size*.48*v*v+12*sway+width*Math.cos(curve);
      const q=spread+turn*35*v*v;
      const light=(1-v)*(.2+.52*fire);
      m.point(u,v,x+cs*q-sn*flow,y+sn*q+cs*flow,
        base+48+k*(d*48-36)+11*sway,light,.47*light,.09*light);
    });
  }
}
