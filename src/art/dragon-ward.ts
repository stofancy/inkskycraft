// 从额印里游出来的纸替身。传招和替玩家挡击共用头、纸面和四爪，只有游动的脊线不同。
import type { Renderer } from '../gl/renderer';
import { foldedHead } from './dragon-crown';
import { ease } from './dragon-skin';

type Point={x:number;y:number};
const gold=[1.21,.99,.73];
const PI=Math.PI;

// 让逐渐缩小的尾巴沿龙首的旧轨迹走。每次取样都在本地法线方向折一圈纸。
export function ward(r:Renderer,t:number,scale:number,alpha:number,path:(d:number)=>Point) {
  if(alpha<.01) return;
  const m=r.relief, skin=r.atlas.get('pd-vellum'), parts=r.atlas.get('pd-scroll-parts');
  const lengths=scale>.16?6:3, rings=lengths*6;
  const spine=Array.from({length:rings+1},(_,i)=>{
    const d=i/rings, p=path(d), q=path(d+.009);
    const a=Math.atan2(q.y-p.y,q.x-p.x);
    const radius=(37+5*Math.sin(8*d-t*5))*(1-.77*d*d)*scale;
    return {x:p.x,y:p.y,a,cs:Math.cos(a),sn:Math.sin(a),radius};
  });
  const tip=spine[rings], first=spine[0];
  m.pose(tip.x,tip.y,tip.a-PI*.5,scale,gold,alpha,0);
  m.grid(parts,0,6,8,(u,v)=>{
    const x=(u-.55)*137+v*v*(14+21*Math.sin(6*t-5*v));
    m.point(.5*u,.5+.5*v,x,148*(v-.08),6*Math.cos(x*.15),.48,.13,.014);
  });
  if(scale>.13) for(const i of [lengths,4*lengths]) {
    const q=spine[i];
    for(const side of [-1,1]) {
      const wave=Math.sin(5.6*t-i+side);
      m.pose(q.x,q.y,q.a-PI/2+side*(i===lengths?1.47:.87),scale,gold,alpha,0);
      m.grid(parts,0,6,6,(u,v)=>{
        const x=(u-.56)*88*side+wave*14*v*v;
        m.point(u*.5,v*.5,x,18+103*v,v*13,.14,.06,.01);
      });
    }
  }

  for(let i=5;i>=0;i--) {
    const q=spine[i*lengths];
    if(scale>.13) for(const side of [-1,1]) {
      m.pose(q.x,q.y,q.a,q.radius,gold,alpha,0);
      m.grid(parts,0,4,3,(u,v)=>{
        const wave=side*.25*Math.sin(i-t*6+u*2);
        m.point(.5+.5*u,.5+.5*v,u*3.25,side*(1.62-v*1.4+wave*u),.09,.15,.08,.01);
      });
    }
    m.pose(0,0,0,1,gold,alpha,0);
    m.grid(skin,0,8,lengths,(u,v)=>{
      const p=spine[i*lengths+Math.round(v*lengths)];
      const a=(u-.5)*PI, side=Math.sin(a), x=p.radius*side;
      const light=.034+.73*side*side+.09*Math.sin((i+v)*3.75-5*t);
      m.point(v,.17+.67*u,p.x-p.sn*x,p.y+p.cs*x,p.radius*Math.cos(a),
        light,.54*light,.08*light);
    });
  }

  const face={x:first.x,y:first.y,angle:first.a+PI/2,tint:gold,flash:0,alpha};
  const turn=Math.sin(spine[lengths].a-first.a);
  m.focus(first.x,first.y,scale);
  foldedHead(r,face,t,1,turn,.24,.36,1,0,0,true);
  m.focus(0,0,1);
}

// 抬首、回身、归袖。出发处留半个身长的折纸，入怀时由鳞尾追上，避免突然缩成一个点。
export function bequeath(r:Renderer,t:number,age:number,p:Point,reduced:boolean) {
  const s=(age-2.01)/1.89;
  if(s<=0 || s>=1.21) return;
  const flight=ease(s);
  const alpha=ease(s*6)*ease((1.21-s)*7);
  const size=.105+(reduced?.17:.373)*(1-ease((s-.66)/.38));
  const visit=(u:number):Point=>{
    if(u<0) return {x:450-398*u,y:302-613*u};
    const [a,b,x0,y0,x1,y1,x2,y2,x3,y3]=u<.34
      ? [0,.34,450,302,112,106,94,548,436,451]
      : u<.70 ? [.34,.70,436,451,829,340,764,763,438,688]
      : [.70,1,438,688,234,652,p.x-175,p.y+115,p.x-39,p.y+45];
    const v=(u-a)/(b-a), h=1-v;
    const cubic=(x:number,y:number,j:number,k:number)=>x*h*h*h+3*y*h*h*v+3*j*h*v*v+k*v*v*v;
    return {x:cubic(x0,x1,x2,x3),y:cubic(y0,y1,y2,y3)};
  };
  // 轨迹末尾即便玩家离得远，龙身仍按弧长排列。不会因为末段要追上纸鸢而拉长。
  const head=visit(flight), length=size*893;
  const pathPoints=[{...head,at:0}];
  if(!reduced) {
    for(let i=1;pathPoints[i-1].at<1.02;i++) {
      const a=pathPoints[i-1], p=visit(flight-i/128);
      const at=a.at+Math.hypot(p.x-a.x,p.y-a.y)/length;
      pathPoints.push({...p,at});
    }
  }
  let near=1;
  const path=(d:number)=>{
    if(reduced) return {x:450+(p.x-489)*flight+Math.sin(8*d)*size*114,y:302+(p.y-257)*flight-d*size*903};
    while(d>pathPoints[near].at) near++;
    const a=pathPoints[near-1], q=pathPoints[near];
    const k=(d-a.at)/Math.max(.0001,q.at-a.at);
    const wave=Math.sin(10*d-4*t)*size*46*d;
    const x=q.x-a.x, y=q.y-a.y, n=wave/Math.max(.01,Math.hypot(x,y));
    return {x:a.x+x*k-y*n,y:a.y+y*k+x*n};
  };
  if(!reduced) r.relief.illuminate(head.x,head.y,230,.26*alpha,1.26,.66,.26);
  ward(r,t,size,alpha,path);
}
