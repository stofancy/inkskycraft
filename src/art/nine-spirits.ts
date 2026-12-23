import { approach } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { Renderer } from '../gl/renderer';
import { glowDot } from './style';
import type { SpriteDef } from './types';

// 左右件共用一幅画。轴心直接在原画上标定，转动时鳍根、翼根和狮口不会离开本体。
function part(name:string, w:number, h:number, pivot?:[number,number], glow?:SpriteDef['glow']):SpriteDef {
  return {
    id:'guard_'+name, w, h, pivot, image:'art/enemies/nine/'+name+'.png', glow, softGlow:true,
    draw(c) {
      c.fillStyle = name==='lion' ? '#c1401f' : name==='koi' ? '#23776e' : name==='sun' ? '#251a1d' : '#9a5a25';
      c.strokeStyle = '#f6cd78'; c.lineWidth=2;
      c.beginPath(); c.ellipse(0,0,w*.45,h*.45,0,0,Math.PI*2);
      c.fill(); c.stroke();
    },
  };
}
export const NINE_SPRITES: SpriteDef[] = [
  part('lion',192,164,undefined,c=>{
    glowDot(c,-40,10,13,'#ffaf42'); glowDot(c,40,10,13,'#ffaf42');
    glowDot(c,0,-34,8,'#ffba35');
  }),
  part('jaw',142,96), part('bell',28,66,[0,-24]), part('ribbon',51,96,[13,-40]),
  part('koi',84,192,undefined,c=>{
    glowDot(c,-18,62,8,'#62f4e5'); glowDot(c,18,62,8,'#62f4e5');
  }),
  part('tail',116,104,[0,42]), part('fin',83,85,[-34,35]), part('ventral',57,51,[-22,20]),
  // 绣球和套环用金线实边。和敌弹共用发光圆点时，三种狮招在小屏上无法区分。
  {id:'guard_brocade',w:68,h:68,draw(c) {
    const silk=c.createRadialGradient(-8,-12,3,0,0,30);
    silk.addColorStop(0,'#ff913a');silk.addColorStop(.61,'#dc361d');silk.addColorStop(1,'#751e1b');
    c.fillStyle=silk;c.strokeStyle='#612815';c.lineWidth=6;
    c.beginPath();c.arc(0,0,29,0,Math.PI*2);c.fill();c.stroke();
    c.strokeStyle='#ffe191';c.lineWidth=3;c.stroke();
    c.save();
    for(let k=0;k<6;k++){
      c.rotate(Math.PI/3);
      c.beginPath();c.moveTo(0,-4);c.bezierCurveTo(18,-19,2,-28,0,-28);
      c.bezierCurveTo(-2,-28,-18,-19,0,-4);
      c.fillStyle=k%2?'#af241d':'#ed6835';c.fill();c.stroke();
      c.fillStyle='#fff4b2';c.beginPath();c.arc(0,-20,2.5,0,Math.PI*2);c.fill();
    }
    c.restore();
    c.fillStyle='#174f4f';c.beginPath();c.arc(0,0,7,0,Math.PI*2);c.fill();c.stroke();
  }},
  {id:'guard_ring',w:78,h:78,draw(c) {
    const gold=c.createLinearGradient(-14,-28,14,30);
    for(const [i,color] of ['#ffe8a3','#b2611b','#fff5b3','#eea134','#ffda69'].entries())gold.addColorStop(i/4,color);
    c.beginPath();c.arc(0,0,29,0,Math.PI*2);
    c.lineWidth=15;c.strokeStyle='#532819';c.stroke();
    c.lineWidth=10;c.strokeStyle=gold;c.stroke();
    c.save();
    for(let k=0;k<4;k++){
      c.rotate(Math.PI/2);
      c.fillStyle='#83311d';c.fillRect(-6,-35,12,12);
      c.fillStyle='#fff9c4';c.fillRect(-2,-36,4,14);
    }
    c.restore();
  }},
  part('sun',92,182,undefined,c=>glowDot(c,0,11,25,'#ff8a1e')),
  part('fan',125,126,[0,52]), part('wing',184,156,[-77,16]), part('claw',34,70,[11,-27]),
];

// 动作取战斗时钟。停顿时不积累摆幅，重复渲染同一帧也不会推进招式。
export function stepSpirit(e:Enemy,dt:number) {
  const pose = e.data;
  pose.prep = approach(pose.prep ?? 0,e.frame===1 ? 1 : 0,11,dt);
  pose.release = approach(pose.release ?? 0,e.frame===2 ? 1 : 0,16,dt);
}

// 左右件共用挂点。根部随躯干，梢部按距离晚半拍，避免抬翼和追身时整幅画同步摇摆。
const unit=(v:number)=>Math.min(1,Math.max(0,v));
const hill=(x:number,y:number)=>unit(1-x*x-y*y);

export function drawSpirit(r:Renderer,e:Enemy,x:number,y:number,sx:number,sy:number,
  cr:number,cg:number,cb:number,glow:number,reduced:boolean) {
  const m=r.relief, c=e.cosA, s=e.sinA, facing=sx<0 ? -1:1;
  const t=e.age, amp=reduced ? .18:1;
  const prep=e.data.prep ?? 0, open=e.data.release ?? 0;
  const wave=Math.sin(t*6.2)*amp, tint=[cr,cg,cb];
  const turn=amp*(.15*Math.sin(t*4.4)+.2*e.angle);
  const echo=e.def.sprite==='guard_koi' && !!e.parent;
  const eclipse=e.def.sprite==='guard_sun' && e.data.charging;
  // 同一次抛羽发三拍，翅根跟落点，翼尖的折返略晚。追击时羽根仍在缓慢呼吸。
  const flap=(delay:number)=>{
    const time=t-(e.data.downbeat??-10)-delay;
    return time<0 || time>.45 ? 0 : Math.sin(time*14.8)*Math.exp(-time*5.6);
  };
  const bend=(v:number)=>amp*(1-v)**1.7*Math.sin(6.2*t-4*v)*(16+8*open-7*prep);
  function put(name:string,u:number,v:number,rot=0,side=1) {
    const info = name ? r.atlas.get(name) : e.info;
    const px=x+u*sx*c-v*sy*s, py=y+v*sy*c+u*sx*s;
    const angle=e.angle+rot*facing*side;
    r.shadows.push(info,px,py,angle,sx*side,sy,0,0,0,1,1,1,e.alpha);
    m.pose(px,py,angle,sx*side,tint,e.alpha,e.flash*.67,0,sy,glow*(eclipse ? .3 : 1.43));
    m.grid(info,0,Math.ceil(info.w/10),Math.ceil(info.h/9),(a,b)=>{
      const fx=2*a-1, fy=2*b-1;
      let dx=fx*info.w*.5-info.pivot[0], dy=fy*info.h*.5-info.pivot[1];
      let z=0,red=0,green=0,blue=0;
      switch(info.id) {
        case 'guard_lion': {
          const dome=hill(fx,fy),eye=hill((Math.abs(dx)-40)/32,(dy-10)/29);
          const nose=hill(dx/33,(dy-31)/21),cheek=hill((Math.abs(dx)-62)/31,(dy-27)/29);
          z=dome*26+eye*15+nose*17+cheek*10-turn*dx;
          dx+=z*turn; dy+=(prep*6-open*6)*eye+amp*(wave*3-3*open)*cheek;
          red=prep*eye; green=red*.33;
          break;
        }
        case 'guard_jaw': {
          const pitch=amp*(open*.68-prep*.28+.06*wave);
          const front=hill(fx,fy)*9+(1-fx*fx)*10;
          const hinge=dy+22;
          dy=Math.cos(pitch)*hinge+Math.sin(pitch)*front-22;
          z=Math.cos(pitch)*front-Math.sin(pitch)*hinge;
          break;
        }
        case 'guard_bell':
        case 'guard_ribbon': {
          const silk=info.id==='guard_ribbon';
          const curl=b*Math.sin(8*t-6*b+side*.95)*amp;
          const edge=fx*Math.cos(6*b-8*t)*amp;
          dx+=(silk?13:4)*curl; z=(silk?14:6)*curl+edge*(silk?8:2);
          if(!silk) z+=7*hill(fx,(b-.31)*6);
          break;
        }
        case 'guard_koi': {
          // 头部留在真实发射点，背脊从鱼鳃向尾部依次屈曲。
          const spine=hill(fx,fy), crest=hill(fx*2,(b-.79)*5.4);
          const shine=unit(1-10*Math.abs(((b+t*.56)%1)-.52))*spine;
          const yaw=amp*.39*Math.cos(6.2*t-4*b);
          z=19*spine+10*crest-yaw*dx;
          dx+=bend(b)+spine*yaw*15;
          red=shine*(echo ? .8 : .24); green=shine*(echo ? .14 : .65); blue=shine*.88;
          break;
        }
        case 'guard_fin':
        case 'guard_ventral':
        case 'guard_tail': {
          const tail=info.id==='guard_tail',reach=tail?1-b:a;
          const fold=amp*(Math.sin(6.2*t-4*reach+.47*side)*.39+.69*prep-.52*open);
          const arch=reach*(1-reach)*Math.sin(3.2*fx+5*fy+t*6.1);
          if(tail) dx+=14*reach*wave;
          else dx*=Math.cos(fold);
          z=(tail?-dy:dx)*Math.sin(fold)+arch*29*amp;
          green=reach*open*.41; blue=green*.91;
          break;
        }
        case 'guard_sun': {
          const breast=hill(fx,fy),beak=hill(fx*2.3,(dy-61)/30);
          z=breast*26+beak*15-dx*turn;
          dx+=z*turn; dy+=beak*amp*(6*open-5*prep);
          const radius=Math.hypot(dx,dy-11);
          const corona=unit(1-Math.abs(radius-21-2*wave)/8);
          red=corona*(eclipse ? .83 : open+.38);
          green=red*(eclipse ? .19 : .55); blue=eclipse?1.3*red:.12*red;
          break;
        }
        case 'guard_wing': {
          const pull=flap(.14*a);
          const fold=amp*(.36*Math.sin(8*t-3.4*a)+.78*prep-.49*open+.82*pull);
          const y0=dy, reach=unit(a+.12);
          dy=y0*Math.cos(fold)+amp*a*a*(22*pull+19*Math.sin(8*t-3*a));
          dx+=a*amp*(5*Math.sin(t*8-4*a)-9*prep);
          z=y0*Math.sin(fold)+reach*(1-reach)*45-amp*27*a*pull;
          const tip=unit(1-13*Math.abs(a-.9));
          red=(prep+Math.max(0,pull))*tip*.98;green=red*.38;blue=eclipse?red*1.45:.09*red;
          break;
        }
        case 'guard_claw': {
          const pitch=amp*(prep*.96-open*.4+b*.31);
          z=dy*Math.sin(pitch)+6*hill(fx,fy); dy*=Math.cos(pitch);
          break;
        }
        case 'guard_fan':
          z=amp*dy*(.49*open-.28*prep+.19*Math.cos(t*8-3*b))+7*Math.sin(16*fx);
          dx*=1+(open-prep)*amp*.19*(1-b);
          break;
      }
      m.point(a,b,dx,dy,z,red,green,blue);
    });
  }
  switch(e.def.sprite) {
    case 'guard_lion': {
      const bite=61+open*25-prep*4+wave*2;
      for(let d=-1;d<=1;d+=2) {
        put('guard_ribbon',d*71,8,.24+Math.sin(7*t+d*.44)*.15*amp+open*.37,d);
        put('guard_ribbon',d*61,26,-.36+wave*.18-open*.36,d);
      }
      put('guard_bell',0,bite+31,-e.angle*.8+.34*Math.sin(5*t-.8)*amp);
      put('guard_jaw',3*turn,bite);
      put('',0,-6+prep*3-5*open);
      break;
    }
    case 'guard_koi': {
      put('guard_tail',bend(.084),-80,wave*.46+.17*Math.sin(t*12)*amp);
      for(let d=-1;d<=1;d+=2) {
        put('guard_ventral',bend(.44)+d*17,-11,-.36+.15*d*wave-.27*prep+.32*open,d);
        put('guard_fin',bend(.67)+d*25,33,-.24+.12*d*wave-.37*prep+.54*open,d);
      }
      put('',0,0);
      break;
    }
    case 'guard_sun': {
      const beat=amp*(.19*Math.sin(t*8.2)*(1-.82*prep)+.53*flap(0));
      put('guard_fan',0,-50,wave*.12);
      for(let d=-1;d<=1;d+=2) {
        put('guard_wing',d*28,8,beat-.28*prep+.24*open,d);
        put('guard_claw',d*28,31-prep*16+open*12,-.46+.15*wave,d);
      }
      put('guard_claw',4,50+open*13-prep*10,.06+wave*.13);
      put('',0,0);
    }
  }
}
