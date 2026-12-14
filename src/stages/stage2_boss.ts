import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { cutMooring, spawnBoat } from './stage2_rescue';
import { bloom, dismantle, expose, finished, lineUp, lockHint, mark, part, pearl, shield } from './stage2_locks';
import { impact, mirageMotion, wind } from './stage2_motion';
import { escortPearl, sendBoats, tideVolleys } from './stage2_tide';

export { Pagoda } from './stage2_pagoda';

const DOWN=Math.PI/2;
const Ghost:EnemyDef={...pearl,sprite:'b_mirage_ghost'};
const Shell:EnemyDef={
  sprite:'b_mirage_shell',hp:1,invulnerable:true,noCollide:true,
  bone:{rot:{amplitude:.047,period:3.4,ease:'inOutSine'}},
  deform:{breath:.018,speed:1.9,weight:[0,1]},
};
const Head:EnemyDef={
  sprite:'b_mirage_head',hp:1,invulnerable:true,noCollide:true,
  bone:{rot:{amplitude:.06,period:3.1,ease:'inOutSine'}},
  deform:{sway:6,breath:.015,speed:2.2,weight:[.1,1]},
};

// 空珠拉开，实珠下探。一、二号灯舟各能打掉一处扰射。
function* reflection(g:G,body:Enemy,jewel:Enemy):Co {
  const ghosts=[-1,1].map(d=>{
    const n=part(g,body,[d*232,190],'purple','虚珠',90,Ghost);
    n.alpha=.78;n.tint=[1.15,.58,1.4];
    return n;
  });
  body.data.bodyPhase='瞄准双波纹';
  yield* expose(g,body,jewel,{hp:490,time:19,name:'听潮辨珠'},function*(){
    body.data.hudHint='开瓣时圈住实珠';
    g.fork(lineUp(g,[jewel],52));
    sendBoats(g,ghosts.slice(0,g.rescued),'虚珠');
    for(let k=0;;k++){
      const d=k%2 ? -1 : 1;
      // 一边沉珠，一边翻出倒影。虚珠离手前击碎它，可以在这一岸留出整条通道。
      for(const n of ghosts)if(!n.dead){
        const side=Math.sign(n.offX);
        g.fork(n.tween('offX',side*(side===d ? 286 : 204),.77));
        g.fork(n.tween('offY',side===d ? 143 : 255,.77));
        wind(g,body.data.shells[side<0?0:1],.77);
      }
      g.fork(jewel.tween('offY',k%2 ? 168 : 262,.77));
      yield* jewel.tween('offX',d*(k%4<2?115:157),.77);
      for(const n of ghosts)if(!finished(n)){
        const side=Math.sign(n.offX);
        impact(g,body.data.shells[side<0?0:1]);
        g.fan(n.x,n.y,DOWN+side*(k%2 ? -.17 : .22),4,.95,123,{shape:'orb',color:'violet'});
      }
      const angle=g.aim(jewel.x,jewel.y);
      const volley={angle,count:5,spread:k%2 ? .85 : 1.15};
      const stopped=yield* bloom(g,jewel,1.07*g.difficulty.warn,volley);
      jewel.data.charging=false;
      if(!stopped){
        impact(g,body);
        g.sfx('boss:pearl',{pan:(jewel.x-450)/530});
        g.fan(jewel.x,jewel.y,angle,volley.count,volley.spread,k%2 ? 181 : 163,{shape:'rice',color:'cyan'});
      }
      yield* g.wait(1.25/g.difficulty.aggression);
    }
  },{phantoms:ghosts});
  for(const n of ghosts)if(!n.dead)g.remove(n);
  g.fork(jewel.tween('offY',body.info.anchors.pearl[1],.48));
  yield* jewel.tween('offX',0,.48);
}

// 铜锁挂在壳的铰链下方。先掀哪一边，船工就从哪一边进场接潮。
function* hinges(g:G,body:Enemy,shells:Enemy[]):Co {
  const gates=shells.map((shell,i)=>{
    // 锁垂在壳外。掀壳只能拉紧铜索，不会带着整束预警光横扫。
    const {x,y}=shell.anchor('hinge');
    const n=part(g,body,[x-body.x,y-body.y+106],'red',i?'右渡口':'左渡口',175);
    n.data.tier=shell;n.data.socket='hinge';
    return n;
  });
  body.data.bodyPhase='先开一侧渡口';
  yield* dismantle(g,body,gates,'hinge',{hp:712,time:21,name:'先破哪边，灯舟就从哪边来'},function*(){
    for(let k=0;!gates.every(finished);k++){
      const i=k%2;
      const n=gates[i];
      if(!finished(n)){
        const shell=shells[i], side=i===0 ? -1 : 1;
        n.data.charging=true;
        wind(g,shell,1.18*g.difficulty.warn);
        wind(g,body,1.18*g.difficulty.warn);
        g.laser(n.x,n.y,DOWN,{warn:1.18,duration:.52,width:23,color:'red',follow:n});
        yield* g.until(()=>finished(n),1.18*g.difficulty.warn);
        if(!finished(n)){
          // 壳只压住未打开的一侧，已经打开的出口始终能安全穿过。
          impact(g,shell);
          impact(g,body);
          g.sfx('boss:surf',{pan:side*.53});
          g.fx.impulse?.(side*2,4);
          g.fan(n.x,n.y,DOWN+side*(k%4<2 ? .07 : -.14),7,.67,155,{shape:'petal',color:'violet'});
          g.fx.push(n.x,n.y,0,160,120);
        }
        n.data.charging=false;
        if(!finished(n)){
          yield* g.wait(.55);
          if(!finished(n)){
            const close=k%4<2;
            g.fork(n.tween('offX',side*(close?187:272),.54));
            g.fork(n.tween('offY',close?247:176,.54));
          }
        }
      }
      yield* g.wait(.76/g.difficulty.aggression);
    }
  },(_,i,first)=>{
    const side=i===0 ? -1 : 1;
    shells[i].data.released=true;
    impact(g,shells[i],true);
    impact(g,body,true);
    g.sfx('plank');
    g.fx.impulse?.(side*4,-4);
    if(first){
      body.data.shellExit=side;
      body.data.bodyPhase='掀开另一侧外壳';
      g.caption('青璃',`接潮时，走${side<0?'左':'右'}岸！`,2.8);
    }
  });
}

// 东西两楼照出同一个倒影。两环从不同距离同时穿过旧机位，先开任一侧就能让这对倒影消散。
function* crossing(g:G,body:Enemy,left:Enemy,right:Enemy):Co {
  const x=g.player.x, y=g.player.y, warn=.92*g.difficulty.warn, flight=1.15;
  const linked=()=>!finished(left)&&!finished(right);
  const hint='开一侧楼锁，截断双环';
  const pair=[left,right];
  body.data.hudHint=hint;
  wind(g,body,warn);
  for(const n of pair){
    const dx=x-n.x, dy=y-n.y;
    n.data.volley={start:g.t,warn,angle:Math.atan2(dy,dx),cross:Math.hypot(dx,dy)};
  }
  try{
    yield* g.until(()=>!linked(),warn);
    if(!linked())return;
    impact(g,body);
    g.sfx('boss:pearl');
    for(const n of pair){
      const {angle,cross}=n.data.volley;
      const color=n===left?'cyan':'magenta';
      g.shoot(n.x,n.y,angle,cross/flight,{shape:'ring',color,size:19,
        update:b=>{
          if(linked())return;
          g.fx.burst(b.x,b.y,7,84,[.5,1.54,1.42]);
          return false;
        }});
      n.data.volley=undefined;
      // 双环已离锁，交会之前仍可单圈任一侧打散两环。
      n.data.charging=true;
    }
    const rest=2.45/g.difficulty.aggression-warn;
    const start=g.t;
    yield* g.until(()=>!linked(),Math.min(flight,rest));
    for(const n of pair)n.data.charging=false;
    yield* g.wait(rest-(g.t-start));
  }finally{
    for(const n of pair)n.data.volley=n.data.charging=undefined;
    if(body.data.hudHint===hint)body.data.hudHint=lockHint('lock',body.data.parts.filter((n:Enemy)=>!finished(n)).length,true);
  }
}

// 中楼补墨。选岸前援船只拆中楼，玩家开过中楼时就保留船只，等首个边锁被击破。
function* releaseNames(g:G,body:Enemy):Co {
  const locks=[-1,0,1].map((d,i)=>part(g,body,[d*239,d?198:267],'purple',['西楼','中楼','东楼'][i],145));
  body.data.dockChosen=false;
  body.data.bodyPhase='先开左楼或右楼选岸';
  let middleSent=false;
  if(g.rescued>2)g.fork((function*():Co{
    yield* g.wait(2.65);
    if(body.data.dockChosen || finished(locks[1]))return;
    middleSent=true;
    sendBoats(g,[locks[1]],'楼锁',3);
  })());
  yield* dismantle(g,body,locks,'lock',{hp:797,time:25,name:'解开三楼名册'},function*(){
    // 弹体一生成就有碰撞。先让锁芯蓄紫光，开火前被击破的那一路直接空出来。
    const warn=.68*g.difficulty.warn;
    // 中楼先预警，两岸随后一同亮起，仍能任选一岸。在同一轮内保留各自完整的预警时间。
    function* volley(group:Enemy[],angVel:number):Co {
      for(const n of group)if(!finished(n)){
        const side=Math.sign(n.offX);
        wind(g,side ? body.data.shells[side<0?0:1] : body,warn);
        n.data.volley={start:g.t,warn,angle:DOWN-side*(angVel<0 ? .28 : .09),spread:.88,count:5};
      }
      yield* g.wait(warn);
      if(group.some(n=>!finished(n)))g.sfx('boss:hinge');
      for(const n of group)if(!finished(n)){
        const {angle,count,spread}=n.data.volley;
        n.data.volley=undefined;
        impact(g,n.offX ? body.data.shells[n.offX<0?0:1] : body);
        g.fan(n.x,n.y,angle,count,spread,132,{shape:'orb',color:'violet',angVel});
      }
    }
    try{
      for(let k=0;!locks.every(finished);k++){
        if(k%2 && !body.data.dockChosen && g.player.alive && g.player.y>locks[0].y+160
            && !finished(locks[0]) && !finished(locks[2])){
          yield* crossing(g,body,locks[0],locks[2]);
          continue;
        }
        const spin=k%2 ? .05 : -.05;
        const delay=finished(locks[1]) ? 0 : .46*g.difficulty.warn;
        if(delay){
          g.fork(volley([locks[1]],spin));
          yield* g.wait(delay);
        }
        yield* volley([locks[0],locks[2]],spin);
        // 换楼只发生在弹已离锁之后，双环从锁定到交会均不改变出发点。
        for(const [i,n] of locks.entries())if(!finished(n)){
          g.fork(n.tween('offX',(i-1)*(spin<0 ? 183 : 252),.6));
          g.fork(n.tween('offY',i===1 ? spin<0?207:267 : spin<0?267:198,.6));
        }
        yield* g.wait(2.45/g.difficulty.aggression-warn-delay);
      }
    }finally{
      for(const n of locks)n.data.volley=undefined;
    }
  },(n,i)=>{
    impact(g,body,true);
    if(i!==1)impact(g,body.data.shells[i===0?0:1],true);
    if(i===1)g.drop('ink',n.x,n.y+190);
    else if(!body.data.dockChosen && !n.data.byBoat){
      body.data.dockChosen=true;
      body.data.dock=i-1;
      const first=middleSent ? 4 : 3;
      if(g.rescued>=first){
        const pending=middleSent ? [locks[2-i]] : [locks[1],locks[2-i]];
        sendBoats(g,pending.filter(lock=>!finished(lock)).slice(0,g.rescued-first+1),'楼锁',first);
      }
      g.caption('船工',body.data.dock===body.data.shellExit?'退潮后躲到我船后，船篷能挡弹！':'我去对岸等你。退潮后，从河心向我拉绳！',2.8);
    }
    g.fx.burst(n.x,n.y,18,144,[.45,1.3,1.46]);
  });
}

function* holdPassage(g:G,body:Enemy,jewel:Enemy,boat:Enemy):Co {
  body.data.bodyPhase='飞到灯舟后方';
  yield* expose(g,body,jewel,{hp:490,time:20,name:'灯舟迎潮'},function*(){
    body.data.bodyPhase='追击实珠';
    g.fork(lineUp(g,[jewel],80));
    yield* tideVolleys(g,jewel,true,warn=>bloom(g,jewel,warn));
  },{boat});
}

// 射击和划缆从一开始就能用。若先打完两座镜架，静默收掉绳桩，结束同一次断缆判定。
function* unmoor(g:G,body:Enemy,boat:Enemy):Generator<unknown,boolean,unknown> {
  const braces=[-230,230].map(x=>part(g,body,[x,262],'red',x<0?'左镜架':'右镜架',116));
  let done=false,cut=false;
  g.fork((function*():Co{
    cut=(yield* cutMooring(g,boat,450,5))!==undefined;
    done=true;
  })());
  yield;
  const rope=g.liveEnemies().find(n=>n.data.cue==='rope');
  if(rope)rope.data.braces=braces;
  while(!done){
    if(rope && braces.every(finished))g.remove(rope);
    yield;
  }
  if(!cut && braces.some(n=>!finished(n))){
    mark(body,'brace',braces);
    g.caption('青璃','船还拴着。圈住镜架，或开火打碎它！',3);
    const pending=()=>braces.reduce((count,n)=>count+Number(!finished(n)),0);
    for(let left=pending();left;left=pending()){
      body.data.hudHint=lockHint('brace',left);
      yield* g.until(()=>pending()<left);
    }
    body.data.cue=undefined;
  }
  for(const n of braces)g.remove(n);
  boat.data.cue='castOff';boat.data.savedAt=g.t;
  boat.data.savedX=boat.x;boat.data.savedY=boat.y;
  g.sfx('counter_success');
  g.fx.shockwave(boat.x,boat.y,180,6,.52);
  if(cut)g.drop('ink',boat.x,boat.y);
  return cut;
}

function* freeBoat(g:G,body:Enemy,jewel:Enemy,boat:Enemy):Generator<unknown,number,unknown> {
  const dock=body.data.dock as number;
  body.data.bodyPhase='放走灯舟';
  boat.mirror=dock>0;
  g.fork(jewel.tween('offY',240,.8));
  yield* boat.moveTo(450+dock*245,665,.8);
  const cut=yield* unmoor(g,body,boat);
  body.data.rescueBoost=cut;body.data.rescueSide=dock;
  const same=dock===body.data.shellExit;
  g.fork(boat.moveTo(450+dock*(same?159:252),same?681:566,.76));
  body.data.bodyPhase='从灯舟这侧追打实珠';
  return cut ? .32 : 0;
}

function* breakMirrors(g:G,body:Enemy,jewel:Enemy,boat:Enemy):Co {
  yield* expose(g,body,jewel,{hp:555,time:29,name:'灯舟开路'},
    function*(){
      g.fork(lineUp(g,[jewel],95));
      yield* escortPearl(g,body,jewel,boat);
    },{opening:freeBoat(g,body,jewel,boat),final:true});
  g.fork(boat.moveTo(450+body.data.dock*252,566,.6));
}

// 划开压在船家名字上的两道封条，珠子会飞回刚才选的船。
function* returnHome(g:G,body:Enemy,jewel:Enemy,boat:Enemy):Co {
  body.data.finalStroke=true;
  boat.data.cue=body.data.cue=undefined;
  body.data.phase=6;
  body.data.bodyPhase='划破封条';
  g.caption('藏灯',`${body.data.dock<0?'西':'东'}岸的船在等。把名字送过去。`,2.4);
  jewel.invulnerable=jewel.data.decorative=true;
  jewel.data.weakWeapon='purple';jewel.data.weakLabel='姓名珠';
  jewel.alpha=1;jewel.glow=2;
  g.fork(jewel.tween('offX',0,.62));
  yield* jewel.tween('offY',330,.72,'outCubic');
  while(!(yield* g.sealTarget(jewel,'破契还名','竖划两道封条，把名字还给船家'))){
    g.caption('青璃','从上往下，划过两道封条和中间的珠子。',2);
    yield* g.wait(1);
  }
  body.data.bodyPhase=jewel.data.weakWeapon=jewel.data.weakLabel=undefined;
  boat.data.cue='home';boat.data.pearl=jewel;
  jewel.tint=[1.6,1.1,.5];
  g.bg(5,0,1.5);
  g.fork(jewel.tween('offX',boat.x-body.x,1.05));
  g.fork(jewel.tween('scaleX',.42,1.05));
  g.fork(jewel.tween('scaleY',.42,1.05));
  yield* jewel.tween('offY',boat.y-body.y-125,.5,'outCubic');
  yield* jewel.tween('offY',boat.y-body.y,.55,'inQuad');
  g.remove(jewel);
  boat.glow=2.3;boat.tint=[1.6,1.25,.85];
  g.bg(7,1,1.15);
  g.fx.shockwave(boat.x,boat.y,260,7,.74);
  g.fx.burst(boat.x,boat.y,30,130,[1.7,1.25,.45]);
  g.caption('藏灯','名归其主。去哪里，让他们自己选。',2.4);
  boat.mirror=boat.x<450;
  yield* boat.moveBy(body.data.dock*220,-215,1.52,'inQuad');
  g.remove(boat);
}

export const Mirage:EnemyDef={
  sprite:'b_mirage_body',hp:1,score:80000,explosion:'xl',invulnerable:true,noCollide:true,
  boss:{name:'蜃 · 藏灯',phases:6,music:'mirage',departure:'dive'},
  *ai(e,g):Co {
    const start=e.data.startPhase??1;
    e.data.decorative=true;
    e.data.shellExit=e.data.dock=g.chapterPath.shellExit??-1;
    g.bg(5,1,1.82);
    const shells=[false,true].map(mirror=>g.attach(e,Shell,'shellL',{mirror}));
    for(const shell of shells){
      shell.data.decorative=true;
      if(start>2){shell.data.open=1;shell.data.released=true;}
    }
    e.data.shells=shells;
    const head=g.attach(e,Head,'head');
    head.data.decorative=true;
    const jewel=part(g,e,'pearl','blue','实珠 · 双波纹',490,pearl);
    e.data.pearl=jewel;
    e.run(mirageMotion(g,e,head,shells,jewel));
    shield(jewel);
    yield* e.moveTo(450,230,1.82);
    if(start<=1)yield* reflection(g,e,jewel);
    if(start<=2)yield* hinges(g,e,shells);
    g.chapterPath.shellExit=e.data.shellExit;
    e.data.dock=g.chapterPath.dock??e.data.shellExit;
    if(start<=3)yield* releaseNames(g,e);
    g.chapterPath.dock=e.data.dock;
    const boat=spawnBoat(g,450+225*e.data.shellExit,680);
    boat.data.lampBearer=!!g.chapterPath.riverLamp;
    if(start<=4)yield* holdPassage(g,e,jewel,boat);
    if(start<=5)yield* breakMirrors(g,e,jewel,boat);
    else {boat.x=450+e.data.dock*252;boat.y=566;}
    yield* returnHome(g,e,jewel,boat);
  },
};
