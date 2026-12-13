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
export const NINE_SPRITES = [
  part('lion',192,164,undefined,c=>{
    glowDot(c,-40,10,13,'#ffaf42'); glowDot(c,40,10,13,'#ffaf42');
    glowDot(c,0,-34,8,'#ffba35');
  }),
  part('jaw',142,96), part('bell',28,66,[0,-24]), part('ribbon',51,96,[13,-40]),
  part('koi',84,192,undefined,c=>{
    glowDot(c,-18,62,8,'#62f4e5'); glowDot(c,18,62,8,'#62f4e5');
  }),
  part('tail',116,104,[0,42]), part('fin',83,85,[-34,35]), part('ventral',57,51,[-22,20]),
  part('sun',92,182,undefined,c=>glowDot(c,0,11,25,'#ff8a1e')),
  part('fan',125,126,[0,52]), part('wing',184,156,[-77,16]), part('claw',34,70,[11,-27]),
];

// 动作取战斗时钟。停顿时不积累摆幅，重复渲染同一帧也不会推进招式。
export function stepSpirit(e:Enemy,dt:number) {
  const pose = e.data;
  pose.prep = approach(pose.prep ?? 0,e.frame===1 ? 1 : 0,11,dt);
  pose.release = approach(pose.release ?? 0,e.frame===2 ? 1 : 0,16,dt);
}

export function drawSpirit(r:Renderer,e:Enemy,x:number,y:number,sx:number,sy:number,
  cr:number,cg:number,cb:number,glow:number,reduced:boolean) {
  const c=e.cosA, s=e.sinA, facing=sx<0 ? -1:1;
  const t=e.age, amp=reduced ? 0 : 1;
  const prep=e.data.prep ?? 0, open=e.data.release ?? 0;
  const wave=Math.sin(t*6.2)*amp;
  function put(name:string,u:number,v:number,turn=0,side=1) {
    const info = name ? r.atlas.get(name) : e.info;
    const px=x+u*sx*c-v*sy*s, py=y+v*sy*c+u*sx*s;
    const angle=e.angle+turn*facing*side;
    r.shadows.push(info,px,py,angle,sx*side,sy,0,0,0,1,1,1,e.alpha);
    r.air.push(info,px,py,angle,sx*side,sy,0,e.flash,glow,cr,cg,cb,e.alpha);
  }
  switch(e.def.sprite) {
    case 'guard_lion': {
      const bite=61+open*24-prep*4+wave*2;
      for(let d=-1;d<=1;d+=2) {
        put('guard_ribbon',d*71,8,.24+Math.sin(7*t+d*.44)*.15*amp+open*.37,d);
        put('guard_ribbon',d*61,26,-.36+wave*.18-open*.36,d);
      }
      put('guard_bell',0,bite+31,-e.angle*.8+.21*Math.sin(5*t-.8)*amp);
      put('guard_jaw',0,bite);
      put('',0,-6+prep*3-5*open);
      break;
    }
    case 'guard_koi': {
      put('guard_tail',0,-80,wave*.44+.13*Math.sin(t*12)*amp);
      for(let d=-1;d<=1;d+=2) {
        put('guard_ventral',d*17,-11,-.36+.15*d*wave-.27*prep+.32*open,d);
        put('guard_fin',d*25,33,-.24+.12*d*wave-.37*prep+.54*open,d);
      }
      put('',0,0);
      break;
    }
    case 'guard_sun': {
      // 两侧爪扣着翼下，第三足从胸前踏出。日蚀蓄力时提翼，抛羽时压低。
      const beat=.22*Math.sin(t*8.2)*amp*(1-.82*prep);
      put('guard_fan',0,-50,wave*.1);
      for(let d=-1;d<=1;d+=2) {
        put('guard_wing',d*28,8,beat-.28*prep+.24*open,d);
        put('guard_claw',d*28,31-prep*16+open*12,-.46+.15*wave,d);
      }
      put('guard_claw',4,50+open*13-prep*10,.06+wave*.13);
      put('',0,0);
    }
  }
}
