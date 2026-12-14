// 发力点跟着当前亮锁走。锁和珠保持在瞄准点，檐、壳和龙首从挂点向它们发力。
import { approach, clamp } from '../core/math';
import type { Co, G } from '../game/api';
import type { Enemy } from '../game/enemy';

export function wind(g:G,n:Enemy,seconds:number) {
  n.data.drawBack={at:g.t,seconds};
}

export function impact(g:G,n:Enemy,broken=false) {
  n.data.drawBack=undefined;
  n.data[broken?'recoilAt':'slamAt']=g.t;
  if(broken)n.data.slamAt=undefined;
}

function pose(g:G,n:Enemy) {
  const a=n.data.drawBack;
  const t=a ? (g.t-a.at)/a.seconds : 0;
  // 最后约八分之一拍松开，碰到水面之后速度骤降。截招只后仰，不再落下。
  n.data.windup=t<1 ? Math.sin(Math.min(1,t*1.2)*Math.PI/2)*Math.min(1,(1-t)*7) : 0;
  // 命中之前先伸到一半。预警被取消后不再续演扑击。
  const reach=t<1 ? .6*Math.max(0,1-(1-t)*7)**2 : 0;
  n.data.strike=Math.max(reach,Math.max(0,1-(g.t-(n.data.slamAt??-1))/.52)**2);
  const age=g.t-(n.data.recoilAt??-1);
  n.data.stagger=Math.min(1,age/.12)*Math.max(0,1-age/.86)**1.5;
  return n.data;
}

export function* towerMotion(g:G,body:Enemy,tiers:Enemy[]):Co {
  while(!body.dead){
    const {windup,strike,stagger,heart}=pose(g,body);
    body.glow=1+.6*windup+strike;
    // 塔心横移时，中轴底端随之偏转。挂在塔上的目标不跟着偏斜，以免改变已预告的光路。
    const lean=heart ? -heart.offX/1130 : 0;
    body.angle=approach(body.angle,lean,6,g.dt);
    if(heart){
      if(heart.dead)return;
      heart.offRot=-body.angle;
      const bottom=body.local(heart.offX,heart.offY);
      body.x+=450+heart.offX-bottom.x;
      body.y+=300+heart.offY-bottom.y;
    }
    for(const [i,tier] of tiers.entries()){
      if(tier.dead || tier.data.sinking)continue;
      const a=pose(g,tier), d=i===0?-1:1;
      tier.offRot=d*(.19*a.strike-.22*a.windup)+.035*Math.sin(body.age*2.5-i);
      tier.offY=body.info.anchors['tier'+(i+1)][1]-28*a.windup+33*a.strike-17*stagger;
      tier.scaleY=tier.scaleX*(1+.18*a.windup-.21*a.strike);
      tier.glow=1+.85*a.windup+1.3*a.strike;
    }
    yield;
  }
}

export function* mirageMotion(g:G,body:Enemy,head:Enemy,shells:Enemy[],jewel:Enemy):Co {
  while(!body.dead){
    const {windup,strike,stagger,finalStroke}=pose(g,body);
    const aim=body.data.axle && !body.data.axle.dead ? body.data.axle : jewel;
    const turn=clamp((aim.x-body.x)/235,-1,1);
    const nod=finalStroke ? .75 : strike;
    head.offX=approach(head.offX,turn*42,6,g.dt);
    head.offY=body.info.anchors.head[1]+nod*39-36*windup-47*stagger+5*Math.sin(body.age*2);
    head.offRot=-head.offX*.008;
    head.scaleY=1+.14*nod-.11*windup;
    head.glow=1+.9*windup+strike;
    Object.assign(head.data,{windup,strike,stagger});
    for(const [i,shell] of shells.entries()){
      const side=i?1:-1;
      const a=pose(g,shell);
      const fold=a.open=approach(a.open??0,a.released?1:0,6,g.dt);
      const spread=.35*fold+.27*windup+.19*a.windup+.36*stagger+.22*a.stagger;
      shell.offRot=side*(.24*strike+.22*a.strike-spread+.06*Math.sin(body.age*2.4));
      shell.scaleY=1-.16*fold+.09*windup-.13*a.strike;
      shell.alpha=1-.32*fold;
      shell.glow=1+.55*windup+.85*a.windup+a.strike;
    }
    yield;
  }
}
