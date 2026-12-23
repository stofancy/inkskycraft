// 蜃灵的长身。头走到哪，身子像水草一样被拖过去：关节只被前一节牵着，带一点惯性，弯得过头就自己松开。
// 游动的波只加在最后给出的位置上，不参与牵引，所以停下来也不会缩成一团。
import { TAU, clamp01, mix, smooth, turn } from './boss-kit';

export const LINKS=26, LINK=38;
interface Node { x:number; y:number; px:number; py:number; depth:number }
/** 画身子和判定都读这一份。nx、ny 指向身子右侧。 */
export interface Rib { x:number; y:number; nx:number; ny:number; wide:number; depth:number }

const NECK=52;
/** 从颈到尾的宽度。胸口最粗，往后慢慢收成一缕。 */
export const girth=(k:number)=>{ const u=k/LINKS; return (100+26*smooth(u*5)-108*smooth((u-.32)/.68))*(1-.25*smooth((.06-u)/.06)); };

export class Eel {
  readonly ribs:Rib[]=Array.from({length:LINKS+1},()=>({x:0,y:0,nx:1,ny:0,wide:1,depth:0}));
  private readonly nodes:Node[]=[];
  private beat=0;
  private pace=0;
  /** 摆得多大，1 是平常游动。 */
  sway=1;

  place(x:number,y:number,angle:number) {
    this.nodes.length=0;
    const bx=Math.sin(angle), by=-Math.cos(angle);
    for(let k=0;k<=LINKS;k++) {
      const d=NECK+k*LINK, side=46*Math.sin(k*.42)*clamp01(k/6);
      const nx=x+bx*d-by*side, ny=y+by*d+bx*side;
      this.nodes.push({x:nx,y:ny,px:nx,py:ny,depth:0});
    }
    this.shape(x,y,angle,1);
  }

  get placed() { return this.nodes.length>0; }

  /** depth 0 是水面上，1 是整个沉在水里。沉浮从头往尾一节节传过去。 */
  tick(x:number,y:number,angle:number,scale:number,depth:number,t:number,dt:number) {
    const p=this.nodes;
    if(!(dt>0) || !p.length) return;
    const f=dt*60, keep=Math.pow(.93,f), link=LINK*scale;
    const bx=Math.sin(angle), by=-Math.cos(angle);
    const neck=p[0], speed=Math.hypot(x+bx*NECK*scale-neck.x,y+by*NECK*scale-neck.y)/dt;
    this.pace+=(Math.min(1400,speed)-this.pace)*(1-Math.exp(-dt*5));
    this.beat+=dt*(2.1+this.pace*.0062);
    neck.px=neck.x; neck.py=neck.y;
    neck.x=x+bx*NECK*scale; neck.y=y+by*NECK*scale;
    neck.depth+=(depth-neck.depth)*(1-Math.exp(-dt*12));
    let axis=Math.atan2(by,bx);
    for(let k=1;k<=LINKS;k++) {
      const a=p[k-1], c=p[k];
      const vx=(c.x-c.px)*keep, vy=(c.y-c.py)*keep;
      c.px=c.x; c.py=c.y;
      // 水流：每一节被推的方向错开一点，静下来时整条身子还在缓缓飘。
      c.x+=vx*.82+Math.sin(t*.83+k*.37)*17*dt;
      c.y+=vy*.82+(Math.cos(t*.71+k*.29)*13-9)*dt;
      let aim=Math.atan2(c.y-a.y,c.x-a.x);
      const most=k===1?.95:.36+.006*k, off=turn(axis,aim);
      if(Math.abs(off)>most) aim=axis+Math.sign(off)*(most+(Math.abs(off)-most)*Math.exp(-dt*16));
      c.x=a.x+Math.cos(aim)*link; c.y=a.y+Math.sin(aim)*link;
      axis=aim;
      c.depth+=(a.depth-c.depth)*(1-Math.exp(-dt*(9+.013*this.pace)));
    }
    this.shape(x,y,angle,scale);
  }

  private shape(x:number,y:number,angle:number,scale:number) {
    const p=this.nodes, wave=this.sway*(1+.55*smooth(this.pace/900));
    for(let k=0;k<=LINKS;k++) {
      const a=p[Math.max(0,k-1)], c=p[Math.min(LINKS,k+1)], r=this.ribs[k], l=Math.hypot(c.x-a.x,c.y-a.y)||1;
      const tx=k?(c.x-a.x)/l:Math.sin(angle), ty=k?(c.y-a.y)/l:-Math.cos(angle);
      const w=wave*(2+21*Math.pow(k/LINKS,.9))*Math.sin(this.beat-k*.43)*smooth(k/3);
      r.nx=-ty; r.ny=tx;
      r.x=p[k].x+r.nx*w; r.y=p[k].y+r.ny*w;
      r.wide=girth(k)*scale; r.depth=p[k].depth;
    }
  }

  /** 沿身子取一点，s 以节为单位，可以是小数。 */
  at(s:number):Rib {
    s=Math.min(LINKS,Math.max(0,s));
    const i=Math.min(LINKS-1,Math.floor(s)), u=s-i, a=this.ribs[i], c=this.ribs[i+1];
    const nx=mix(a.nx,c.nx,u), ny=mix(a.ny,c.ny,u), l=Math.hypot(nx,ny)||1;
    return {x:mix(a.x,c.x,u),y:mix(a.y,c.y,u),nx:nx/l,ny:ny/l,wide:mix(a.wide,c.wide,u),depth:mix(a.depth,c.depth,u)};
  }
  /** 身子上某处此刻的摆动，给鳍和须借拍子。 */
  phase(k:number) { return this.beat-k*.43; }
  get haste() { return clamp01(this.pace/900); }
}

/** 水泡、鳍边上常用的一点抖动。 */
export const flutter=(t:number,seed:number)=>Math.sin(t*2.3+seed*TAU)+.5*Math.sin(t*4.1+seed*11);
