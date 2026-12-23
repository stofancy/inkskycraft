// 鹏的分件贴图。图在 public/art/bosses/ch3/peng/，战场底图由 r.pictures 按需加载，不登记在这里。
// 骨架在 stages/boss-peng-rig.ts，画法在 stages/boss-peng-draw.ts。
import type { SpriteDef } from '../types';
import { BODY, DECREE, WING } from '../../stages/boss-peng-rig';

const art=(name:string)=>'art/bosses/ch3/peng/'+name+'.webp';
export const PENG_ARENA=art('arena');
/** 俯冲时要凑到镜头前，图集里按这个倍数存大一号。 */
export const BODY_K=1.9;
export const PENG_PARTS: SpriteDef[] = [
  {
    id:'boss-peng-body', w:BODY.w*BODY_K, h:BODY.h*BODY_K, radius:110, image:art('body'),
    glow(c) {
      c.scale(BODY_K,BODY_K);
      // 只有眼睛自己发光。
      for(const x of [-30,30]) {
        const g=c.createRadialGradient(x,101,1,x,101,19);
        g.addColorStop(0,'#fff0b0'); g.addColorStop(.35,'#ffb42e'); g.addColorStop(1,'#00000000');
        c.fillStyle=g; c.fillRect(x-20,81,40,40);
      }
    },
  },
  { id:'boss-peng-wing', w:WING.w*1.5, h:WING.h*1.5, radius:50, image:art('wing') },
  { id:'boss-peng-tail', w:473, h:282, radius:50, image:art('tail') },
  { id:'boss-peng-talon', w:189, h:331, radius:40, image:art('talon') },
  { id:'boss-peng-feather', w:70, h:277, radius:20, image:art('feather') },
  { id:'boss-peng-decree', w:DECREE.w*1.9, h:DECREE.h*1.9, radius:30, image:art('decree') },
  { id:'boss-peng-sun', w:264, h:264, radius:60, image:art('sun') },
  {
    id:'boss-peng-halo', w:128, h:128,
    draw(c) {
      const g=c.createRadialGradient(0,0,2,0,0,63);
      g.addColorStop(0,'#ffffffff'); g.addColorStop(.3,'#ffffff96'); g.addColorStop(.62,'#ffffff30'); g.addColorStop(1,'#ffffff00');
      c.fillStyle=g; c.fillRect(-64,-64,128,128);
    },
  },
  {
    // 一缕云絮，横着的，边上毛。风道和回流用它堆厚度。
    id:'boss-peng-wisp', w:192, h:64,
    draw(c) {
      for(let i=0;i<46;i++) {
        const u=i/45, x=-78+156*u, body=Math.sin(Math.PI*u)**.8, y=9*Math.sin(u*7.3)+5*Math.sin(u*17+1);
        const r=6+17*body*(.7+.3*Math.sin(i*2.4)), g=c.createRadialGradient(x,y,0,x,y,r);
        g.addColorStop(0,'rgba(255,255,255,'+(.17*body+.03)+')'); g.addColorStop(1,'rgba(255,255,255,0)');
        c.fillStyle=g; c.fillRect(x-r,y-r,r*2,r*2);
      }
    },
  },
  // 翼上的命中圈，本身不画。
  { id:'boss-peng-node', w:8, h:8, radius:52, draw() {} },
];
