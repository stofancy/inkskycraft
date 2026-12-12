import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { core, dismantle, expose, finished, part, shield } from './stage2_locks';
import { spawnBoat } from './stage2_rescue';
import { sendBoats } from './stage2_tide';

const Tier:EnemyDef={sprite:'m_pagoda_tier',hp:1,invulnerable:true,noCollide:true};

function* sink(g:G,tier:Enemy,index:number):Co {
  const side=[-1,1,0][index];
  g.fx.impulse?.(0,4);
  g.fork(tier.tween('offX',side*90,.68,'inQuad'));
  g.fork(tier.tween('offRot',side*.4,.62,'inQuad'));
  g.fork(tier.tween('alpha',0,.84,'inQuad'));
  yield* tier.tween('offY',tier.offY+235,.72,'inQuad');
  g.fx.push(tier.x,tier.y,0,165,145);
  g.fx.burst(tier.x,tier.y,16,136,[.36,1.2,1.5]);
  g.remove(tier);
}

function* dropTiers(g:G,e:Enemy):Co {
  // 上檐先绘，三根铜链各拴到自己那层真实的檐口。
  const tiers=[3,2,1].map(i=>{
    const tier=g.attach(e,Tier,'tier'+i);
    tier.data.decorative=true;
    tier.scaleX=tier.scaleY=1-(i-1)*.16;
    return tier;
  }).reverse();
  yield* e.moveTo(450,222,1.25);
  const chains=[
    part(g,e,[-222,175],'red','下层链',116),
    part(g,e,[222,175],'red','中层链',116),
    part(g,e,[0,235],'purple','上层链',136),
  ];
  for(const [i,n] of chains.entries()){
    n.data.tier=tiers[i];n.data.socket=['chainL','chainR','chain'][i];
  }
  e.data.bodyPhase='断链落檐';
  yield* dismantle(g,e,chains,'chain',{hp:380,time:19,name:'断开三道塔链'},function*(){
    sendBoats(g,chains.slice(0,g.rescued),'塔链');
    for(let k=0;;k++){
      // 下、中、上层依序开闸，折断哪一条，那一路就不会再来潮。
      const n=chains[k%3];
      if(!finished(n)){
        n.glow=2;
        g.laser(n.x,n.y,Math.PI/2,{warn:1.24,duration:.42,width:18,color:'violet',follow:n});
        yield* g.until(()=>finished(n),1.24*g.difficulty.warn);
        if(!finished(n)){
          n.glow=1;
          for(const d of [-1,1])g.fan(n.x,n.y,Math.PI/2+d*.4,3,.33,135,
            {color:'cyan',shape:'rice',delay:.16});
        }
      }
      yield* g.wait(.6/g.difficulty.aggression);
    }
  },(_,i,first)=>{
    if(first)e.data.bank=i===0 ? -1 : i===1 ? 1 : g.player.x<450 ? -1 : 1;
    e.run(sink(g,tiers[i],i));
  });
}

// 塔心左右换岸。先回摆到射击位置，再把两道错开的水幕推下去，给玩家留换边时间。
function* sluice(g:G,heart:Enemy):Co {
  for(let i=0;;i++){
    const d=i%2 ? 1 : -1;
    yield* heart.tween('offX',d*140,.82,'inOutSine');
    heart.glow=2;
    g.fx.charge(heart.x,heart.y,36,.64,[.3,1.25,1.45]);
    yield* g.wait(.64);
    for(let k=0;k<2;k++){
      g.fan(heart.x,heart.y,Math.PI/2-d*(.25+.3*k),8,1.56,136+k*14,
        {color:k ? 'violet' : 'cyan',shape:'petal'});
      yield* g.wait(.4);
    }
    heart.glow=1;
    yield* g.wait(1.16/g.difficulty.aggression);
  }
}

export const Pagoda:EnemyDef={
  sprite:'m_pagoda',hp:1,score:30000,drops:['medal','ink'],explosion:'xl',
  invulnerable:true,noCollide:true,boss:{name:'宝塔 · 锁名断链',phases:3},
  *ai(e,g):Co {
    const start=e.data.startPhase??1;
    e.data.decorative=true;
    // 把檐层挂好再进场，拆开后的检查点直接显示裸露中轴。
    if(start<=1)yield* dropTiers(g,e);
    else yield* e.moveTo(450,222,1.15);
    yield* e.moveTo(450,300,.56);
    const heart=part(g,e,'core','blue','塔心',280,core);
    shield(heart);
    yield* heart.tween('offY',185,.42);
    if(start<=2){
      const boat=spawnBoat(g,450+(e.data.bank??-1)*225,680);
      e.data.bodyPhase='跟船推浪';
      yield* expose(g,e,heart,{hp:155,time:14,name:'开闸放潮'},function*(){
        for(;;){
          g.fan(heart.x,heart.y,Math.PI/2,6,1.3,118,{shape:'rice',color:'cyan'});
          yield* g.wait(2.42/g.difficulty.aggression);
        }
      },{boat});
      g.remove(boat);
    }
    e.data.bodyPhase='射击塔心';
    g.say('算盘','着急','天城拿船家的名字供电！连你师父的也在！',3);
    yield* expose(g,e,heart,{hp:365,time:21,name:'取回原契'},()=>sluice(g,heart));
    g.remove(heart);
  },
};
