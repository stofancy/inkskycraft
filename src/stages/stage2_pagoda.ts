import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { bloom, core, dismantle, expose, finished, lineUp, part, shield } from './stage2_locks';
import { spawnBoat } from './stage2_rescue';
import { sendBoats, tideVolleys } from './stage2_tide';
import { impact, towerMotion, wind } from './stage2_motion';
import { SEAL_FLIGHT } from './stage2_fork';

const Tier:EnemyDef={sprite:'m_pagoda_tier',hp:1,invulnerable:true,noCollide:true};

function* sink(g:G,tier:Enemy,index:number):Co {
  tier.data.sinking=true;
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
  e.run(towerMotion(g,e,tiers));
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
  yield* dismantle(g,e,chains,'chain',{hp:730,time:24,name:'断开三道塔链'},function*(){
    sendBoats(g,chains.slice(0,g.rescued),'塔链');
    for(let k=0;!chains.every(finished);k++){
      // 下、中、上层依序开闸，折断哪一条，那一路就不会再来潮。
      const n=chains[k%3];
      if(!finished(n)){
        n.data.charging=true;
        const tier:Enemy=n.data.tier;
        wind(g,tier,1.24*g.difficulty.warn);
        wind(g,e,1.24*g.difficulty.warn);
        // 两岸轮流放斜光，首轮左链直落、右链照旧机位。米弹只守两翼，侧移后能折回光路。
        const dx=n.offX && k%2 && g.player.alive ? g.player.x-n.x : 0;
        const angle=Math.atan2(Math.max(260,g.player.y-n.y,Math.abs(dx)),dx);
        g.laser(n.x,n.y,angle,{warn:1.24,duration:.42,width:18,color:'violet',follow:n});
        yield* g.until(()=>finished(n),1.24*g.difficulty.warn);
        if(!finished(n)){
          n.data.charging=false;
          impact(g,tier);
          impact(g,e);
          g.fx.push(n.x,n.y,0,192,144);
          g.sfx('boss:hinge',{pan:(n.x-450)/530});
          for(const d of [-1,1])g.fan(n.x,n.y,angle+d*.4,3,.33,135,
            {color:'cyan',shape:'rice',delay:.16});
        }
      }
      if(!finished(n)){
        yield* g.wait(.48);
        // 光束熄灭再换锁位。中链前探，两侧交替向中轴收紧，给下一次射击留一条直路。
        if(!finished(n)){
          const inward=k%6<3;
          const side=Math.sign(n.offX);
          g.fork(n.tween('offX',side*(inward?165:222),.55));
          g.fork(n.tween('offY',side ? inward?224:175 : inward?308:235,.55));
        }
      }
      yield* g.wait(.48/g.difficulty.aggression);
    }
  },(_,i,first)=>{
    if(first)e.data.bank=i===0 ? -1 : i===1 ? 1 : g.player.x<450 ? -1 : 1;
    impact(g,e,true);
    e.run(sink(g,tiers[i],i));
  });
}

// 错过反潮，塔心随水退向接应船。第一道扇浪在这侧留了空档，追过去能对准开瓣处。
function* ebbHeart(g:G,heart:Enemy,bank:number):Co {
  const body=heart.parent!;
  body.data.hudHint=bank<0 ? '追到左岸，开瓣圈塔心' : '追到右岸，开瓣圈塔心';
  g.fork(lineUp(g,[heart],68));
  yield* heart.tween('offX',bank*140,.65,'outQuad');
  yield* tideVolleys(g,heart,false,warn=>bloom(g,heart,warn));
}

// 夺来的金印由灯舟掷回。每印打掉两成塔心，同时截住开场的一道水幕。
function* returnSeals(g:G,heart:Enemy,boat:Enemy,count:number):Co {
  for(let i=0;i<count;i++){
    heart.data.launch={boat,at:g.t,left:count-i};
    yield* g.wait(SEAL_FLIGHT);
    if(heart.hp<=0)break;
    impact(g,heart.parent!,true);
    g.sfx('boss_part',{vol:.72});
    g.fx.shockwave(heart.x,heart.y,186,4,.38);
    g.journal?.event('灯舟回印 · 塔心受损');
    g.damage(heart,.2*heart.maxHp,heart.x,heart.y,true,'ink','mechanism');
  }
  heart.data.launch=undefined;
  boat.vy=215;
  yield* boat.tween('alpha',0,.5);
  if(!boat.dead)g.remove(boat);
}

// 塔心左右换岸。先回摆到射击位置，再把两道错开的水幕推下去，给玩家留换边时间。
function* sluice(g:G,heart:Enemy,boat:Enemy|undefined):Co {
  heart.parent!.data.hudHint='跟塔心换岸，开瓣时圈住';
  g.fork(lineUp(g,[heart],66));
  const seals=g.chapterPath.riverSeals??0;
  if(boat)g.fork(returnSeals(g,heart,boat,seals));
  for(let i=0;;i++){
    const d=i%2 ? 1 : -1;
    // 高低闸交替开，去程先扬起，回程向下甩。开瓣后锁住出水口。
    g.fork(heart.tween('offY',i%2 ? 258 : 185,.82,'inOutSine'));
    yield* heart.tween('offX',d*140,.82,'inOutSine');
    const skipped=i===0?seals:0;
    const firstAngle=i%2 ? .565 : .54;
    const stopped=skipped<2 && (yield* bloom(g,heart,.98*g.difficulty.warn,
      {angle:Math.PI/2+d*(skipped ? .62 : firstAngle),count:8,spread:skipped ? 1.04 : .68}));
    if(skipped>=2)yield* g.wait(.64);
    heart.data.charging=false;
    for(let k=skipped;!stopped && k<2;k++){
      // 两道水幕向对岸铺开。第一道留宽口，后一拍从内侧收窄，塔心正下方始终可追射。
      impact(g,heart.parent!);
      g.sfx('boss:surf',{pan:d*.38,vol:k ? .74 : 1});
      g.fx.push(heart.x,heart.y,-d*140,135,130);
      g.fan(heart.x,heart.y,Math.PI/2+d*(k ? .62 : firstAngle),8,k ? 1.04 : .68,152+k*16,
        {color:k ? 'violet' : 'cyan',shape:'petal'});
      yield* g.wait(.4);
    }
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
    else {e.run(towerMotion(g,e,[]));yield* e.moveTo(450,222,1.15);}
    e.data.bank=g.chapterPath.pagodaBank=e.data.bank??g.chapterPath.pagodaBank??-1;
    yield* e.moveTo(450,300,.56);
    const heart=part(g,e,'core','blue','塔心',280,core);
    e.data.heart=heart;
    shield(heart);
    yield* heart.tween('offY',185,.42);
    const seals=g.chapterPath.riverSeals??0;
    const boat=start<=2||seals ? spawnBoat(g,450+e.data.bank*225,680) : undefined;
    if(boat){
      boat.data.lampBearer=!!g.chapterPath.riverLamp;
      boat.data.towerSeals=seals;
    }
    if(boat && start<=2){
      e.data.bodyPhase='跟船推浪';
      yield* expose(g,e,heart,{hp:155,time:14,name:'开闸放潮'},()=>ebbHeart(g,heart,e.data.bank),{boat});
      if(!seals)g.remove(boat);
      // 收回中轴，让下一段从原处起摆，左右选岸都保留首轮横移。
      if(heart.offX)yield* heart.tween('offX',0,.44,'inOutSine');
    }
    e.data.bodyPhase='射击塔心';
    g.say('算盘','着急','天城拿船家的名字供电！连你师父的也在！',3);
    yield* expose(g,e,heart,{hp:485,time:21,name:'取回原契'},()=>sluice(g,heart,seals?boat:undefined));
    if(boat&&!boat.dead)g.remove(boat);
    e.data.writ={kind:'deed',x:heart.x,y:heart.y,t:0};
    g.remove(heart);
  },
};
