import { extractLoops, pointInPoly } from '../core/math';
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { NetSpider } from './stage2_enemies';

const Rescue: EnemyDef = {sprite:'s2_rescueboat',anim:7,hp:1,invulnerable:true,noCollide:true};
const Mooring: EnemyDef = {sprite:'s2_node',hp:1,invulnerable:true,noCollide:true};
export const FERRY = {x:450,dx:210,y:850,radius:95,hold:.9} as const;
export const MOORING = {bow:63,post:24} as const;
export const ESCORT_TIME=.95;
export const BOARD_RADIUS=135;

export function spawnBoat(g:G,x:number,y:number):Enemy {
  return g.spawn(Rescue,x,y,e=>{
    e.data.contentRole='prop';
    e.data.decorative=true;
    e.mirror=x>450;
  });
}

// 求笔画与水平缆绳的交点。最后一段可能在松手当帧才出现。
function cutAt(pts: readonly number[], left: number, right: number, y: number) {
  if (pts.length < 8) return;
  for (let i=2; i<pts.length; i+=2) {
    const from = pts[i-1], to = pts[i+1];
    if ((from < y) === (to < y)) continue;
    const x = pts[i-2] + (pts[i]-pts[i-2]) * (y-from) / (to-from);
    if (x >= left && x <= right) return x;
  }
}

// 道中与镜中使用同一条紫缆。镜中救舟不给道中计数，避免重复计算。
export function* cutMooring(g:G,boat:Enemy,post:number,seconds:number):Generator<unknown,number|undefined,unknown> {
  const {x,y} = boat;
  const dir=Math.sign(post-x);
  const bow=x+dir*MOORING.bow, endPost=post-dir*MOORING.post;
  const anchor = g.spawn(Mooring,post,y,e => {
    e.data.contentRole='prop';e.data.decorative=true;
    e.data.weakLabel='断缆';
    e.data.cue='rope';
    e.data.boatX=x;
    e.data.boat=boat;
    e.glow=1;
  });
  g.player.ink = Math.max(g.player.ink,0.75);
  g.caption('老盾','船被拴住了！划过紫色缆绳，松手放船！',seconds);
  let end = g.t + seconds;
  let retry = true;
  let seen = g.brush.released;
  let cut: number | undefined;
  while (g.t < end && !boat.dead && !anchor.dead) {
    anchor.data.remaining=end-g.t;
    if (!g.brush.active) anchor.data.weakWeapon=undefined;
    const released = seen !== g.brush.released;
    if (released || g.brush.active) {
      const stroke = released ? g.brush.released : g.brush.pts;
      seen = g.brush.released;
      const hit = cutAt(stroke,Math.min(bow,endPost)-8,Math.max(bow,endPost)+8,y);
      if (released) {
        if (hit !== undefined && g.player.alive) { g.brush.landed(); cut = hit; break; }
        anchor.data.weakWeapon=undefined;
        if(retry){end+=2;retry=false;}
        g.player.ink=Math.max(g.player.ink,.45);
        g.caption('老盾','笔迹要穿过紫线，再试一次！',2);
      } else if (hit !== undefined && !anchor.data.weakWeapon) {
        anchor.data.weakWeapon='blue';
        g.fx.burst(hit,y,14,100,[0.3,1.7,2]);
        g.caption('老盾','划到了，松手放船！',3);
      }
    }
    yield;
  }
  g.remove(anchor);
  if(cut!==undefined){
    boat.data.cutX=cut;boat.data.postX=post;
    boat.data.ropeX=x;boat.data.ropeY=y;
  }
  return cut;
}

// 选中一岸后，船随引航进度靠过去。松开方向或换岸都能反悔。
function* ferry(g:G,boat:Enemy):Generator<unknown,number,unknown>{
  const end=g.t+8;
  let progress=0;
  let side=0;
  boat.data.cue='ferry';
  g.caption('青璃','停在光圈里给我引路。左岸取火力，右岸补墨。',5);
  while(g.t<end){
    const bank=g.player.x<FERRY.x ? -1 : 1;
    const inside=g.player.alive && Math.hypot(g.player.x-(FERRY.x+bank*FERRY.dx),g.player.y-FERRY.y)<=FERRY.radius;
    if(inside){
      if(side!==bank) progress=0;
      side=bank;
      progress=Math.min(1,progress+g.dt/FERRY.hold);
    }else{
      progress=Math.max(0,progress-g.dt*.6);
    }
    boat.data.side=progress>0 ? side : 0;
    boat.data.progress=progress;
    boat.data.remaining=end-g.t;
    boat.x+=(FERRY.x+side*progress*FERRY.dx-boat.x)*Math.min(1,8*g.dt);
    boat.y=560+progress*80;
    boat.mirror=side<0;
    if(progress>=1) return side;
    yield;
  }
  return 0;
}

function* seal(g:G,boat:Enemy):Generator<unknown,boolean,unknown>{
  boat.data.lampBearer=true;
  const lock=g.spawn(Mooring,450,515,n=>{
    n.data.contentRole='prop';n.data.decorative=true;
    n.data.cue='riverSeal';n.data.linkTo=boat.id;n.data.weakLabel='锁芯';
    n.data.boat=boat;
    n.scaleX=n.scaleY=1.4;
  });
  let end=g.t+8, seen=g.brush.released;
  let retry=true;
  g.player.ink=Math.max(g.player.ink,.85);
  g.caption('墨鸢','塔影把船钉住了。绕锁芯画一圈，回到起点再松手。',5);
  while(g.t<end){
    lock.data.remaining=end-g.t;
    const released=seen!==g.brush.released;
    const stroke=released ? g.brush.released : g.brush.pts;
    const ready=(released||g.brush.active) && extractLoops(stroke).some(loop=>pointInPoly(lock.x,lock.y,loop));
    lock.data.ready=ready;
    if(released){
      seen=g.brush.released;
      if(ready && g.player.alive){
        g.brush.landed();
        g.fx.burst(lock.x,lock.y,18,130,[1.6,1.1,.4]);
        g.remove(lock);
        return true;
      }
      if(retry){end+=2;retry=false;}
      g.player.ink=Math.max(.65,g.player.ink);
      g.caption('墨鸢','把锁芯包在圈里，两头相接再松手。',2.6);
    }
    yield;
  }
  g.remove(lock);
  return false;
}

// 两只追兵固定出场，既能射击也能用一笔斩封。靠近船时收网停顿，留一次补救。
const Chaser:EnemyDef={...NetSpider,hp:54,score:650,ai:undefined};
function* closeNet(n:Enemy,x:number):Co {
  // 从屏外两岸拉网，保留原来横斩的时机、贯穿线和追击速度。
  const vx=x<450 ? 16 : -16, vy=34, approach=.65;
  yield* n.moveTo(x+vx*approach,315+vy*approach,approach,'outQuad');
  n.def.noCollide=false;
  n.vx=vx;n.vy=vy;
}
function* pursuit(g:G,boat:Enemy):Generator<unknown,boolean,unknown>{
  const chasers=[220,680].map(x=>g.spawn({...Chaser,noCollide:true},x<450?-70:970,238,n=>{
    n.data.contentRole='normal';n.data.enemyType='netspider';
    n.data.weakWeapon='purple';n.data.weakLabel='收网';n.data.linkTo=boat.id;
    n.run(closeNet(n,x));
  }));
  boat.data.cue='pursuit';
  boat.data.chasers=chasers;
  g.player.ink=Math.max(.65,g.player.ink);
  g.caption('老盾','两边的追兵在收网！开火，或一笔划过两只。',4);
  const end=g.t+10;
  let shot=g.t+2, lastChance=false;
  while(g.t<end){
    const live=chasers.filter(n=>!n.dead);
    if(!live.length) break;
    boat.data.remaining=end-g.t;
    if(!lastChance && end-g.t<3.5){
      lastChance=true;
      for(const n of live)n.stop();
      g.player.ink=Math.max(.55,g.player.ink);
      g.caption('老盾','趁它们停下，横着一笔斩过去！',3);
    }
    if(!lastChance && g.t>=shot){
      for(const n of live)g.fan(n.x,n.y,g.aim(n.x,n.y),3,.8,120,{shape:'rice',color:'violet'});
      shot=g.t+2.4/g.difficulty.aggression;
    }
    yield;
  }
  if(chasers.some(n=>!n.dead)){
    for(const n of chasers) if(!n.dead) g.remove(n);
    return false;
  }
  // 满级雷弧能自动清网，脱险还需要玩家亲自飞去接应。
  g.clearBullets(true);
  boat.data.boarding=true;
  g.caption('青璃','网断了，快飞到灯舟旁接应！',3.5);
  const deadline=g.t+5;
  while(g.t<deadline){
    boat.data.remaining=deadline-g.t;
    if(g.player.alive && Math.hypot(g.player.x-boat.x,g.player.y-boat.y)<=BOARD_RADIUS)return true;
    yield;
  }
  return false;
}

export type Mission='rope'|'ferry'|'riverSeal'|'pursuit';
export type Escort={boat:Enemy;side:number};

export function* rescue(g:G,mission:Mission):Generator<unknown,Escort|undefined,unknown>{
  const boat=mission==='rope' ? spawnBoat(g,195,680) :
    mission==='ferry' ? spawnBoat(g,450,560) :
    mission==='riverSeal' ? spawnBoat(g,705,670) : spawnBoat(g,450,760);
  // 接应圈不能刷在战机脚下，否则自动射击清网就会原地获救。
  // 只在出场时选上游或下游，玩家在清网前主动靠船仍算接应。
  if(mission==='pursuit' && Math.hypot(g.player.x-boat.x,g.player.y-boat.y)<=BOARD_RADIUS){
    boat.y+=g.player.y<boat.y ? 180 : -180;
  }
  let side=boat.x>450 ? 1 : -1;
  let saved:boolean;
  switch(mission){
    case 'rope': saved=(yield* cutMooring(g,boat,495,7))!==undefined;break;
    case 'ferry': side=yield* ferry(g,boat);saved=side!==0;break;
    case 'riverSeal': saved=yield* seal(g,boat);break;
    case 'pursuit': saved=yield* pursuit(g,boat);break;
  }
  if(!saved){
    boat.data.cue=undefined;
    boat.mirror=boat.x<450;
    boat.vx=boat.x<450 ? -100 : 100;
    g.caption('老盾','这艘船退回岸边了。下一阵靠我们自己。',2.6);
    yield* boat.tween('alpha',0,1.1);
    g.remove(boat);
    return;
  }
  g.recordRescue();
  // 记下的是成功救起的第几艘。错过前两艘时，举灯人的船也能在返航队列里认出来。
  if(mission==='riverSeal')g.chapterPath.riverLamp=g.rescued;
  g.clearBullets(true);
  g.sfx('boss:boat_free',{pan:side*.45});
  boat.data.cue='castOff';boat.data.savedAt=g.t;
  boat.data.savedX=boat.x;boat.data.savedY=boat.y;
  boat.glow=1.5;
  boat.mirror=side>0;
  boat.vx=-side*130;boat.vy=315;
  g.drop('medal',boat.x,boat.y);
  if(mission==='ferry'){
    g.drop(side<0 ? 'p' : 'ink',FERRY.x+side*FERRY.dx,720);
    if(side>0)g.player.ink=1;
  }
  if(mission==='riverSeal')g.caption('举灯人','右岸交给我！记住这盏灯，回头我来接你。',3);
  else g.caption('老盾',`救出 ${g.rescued}/4 艘！船工替你打通${side<0?'左':'右'}岸。`,3);
  yield* g.wait(.45);
  boat.stop();
  return {boat,side};
}

// 让刚脱险的船就地还击；玩家先打掉领队时，船工会清掉余弹。
export function* intercept(g:G,escort:Escort,leader:Enemy):Co{
  const {boat,side}=escort;
  boat.data.escortTarget=leader;
  boat.data.escortStart=g.t;
  yield* boat.moveTo(450+side*160,650,ESCORT_TIME);
  if(!leader.dead){
    g.fx.burst(leader.x,leader.y,18,140,[1.7,1.15,.5]);
    g.damage(leader,leader.hp,leader.x,leader.y,true,'ink');
  }
  g.clearBullets(true);
  boat.data.escortTarget=boat.data.cue=undefined;
  boat.vy=290;boat.vx=-side*100;
  yield* boat.tween('alpha',0,1.25);
  g.remove(boat);
}

interface Lamp {
  x:number;
  y:number;
  kind:'start'|'bomb'|'missile';
}

export interface LanternRun {
  crew:Enemy[];
  lamps:Lamp[];
  radius:number;
  timeLeft:number;
  result?:'bomb'|'missile'|'miss';
  resolvedAt:number;
}

// 终段的莲灯顺流而下。先在下游接到火，再逆流飞向一件补给，没有额外救援计数。
export function* lanternRun(g:G,side:number):Co {
  const crew=Array.from({length:g.rescued},(_,i)=>{
    const x=450+(i%2 ? -side : side)*(i<2?246:86);
    const boat=spawnBoat(g,x,1260);
    boat.scaleX=boat.scaleY=.82;
    boat.run(boat.moveTo(x,1100+(i<2?0:55),.72));
    return boat;
  });
  const x=450+210*side;
  const run:LanternRun={crew,radius:78+crew.length*6,timeLeft:1,resolvedAt:0,lamps:[{x,y:770,kind:'start'}]};
  // 借用非碰撞锚点接入现有演出层，灯瓣、倒影和命中圈由同一个坐标绘制。
  const light=g.spawn(Mooring,x,770,n=>{
    n.data.cue='lanternRun';n.data.run=run;
    n.data.contentRole='prop';n.data.decorative=true;n.alpha=0;
  });
  const count=crew.length;
  let duration=2.65*g.difficulty.warn;
  let end=g.t+duration;
  g.caption('青璃',count ? `${count} 艘灯舟回援！飞过金灯，船工替你开路。` : '飞过金灯，借火把敌弹化成金子！',duration);
  while(g.t<end){
    run.timeLeft=(end-g.t)/duration;
    // 增援越多，莲灯被船牵得越稳，接灯范围也越大。
    const drift=(60-count*6)*g.dt;
    for(const lamp of run.lamps)lamp.y+=drift;
    const hit=run.lamps.find(l=>g.player.alive && Math.hypot(g.player.x-l.x,g.player.y-l.y)<=run.radius);
    if(hit){
      g.fx.burst(hit.x,hit.y,18,135,[1.6,1.1,.36]);
      g.fx.shockwave(hit.x,hit.y,185,4,.42);
      g.clearBullets(true);
      if(hit.kind!=='start'){
        run.result=hit.kind;
        g.drop(hit.kind,g.player.x,g.player.y);
        break;
      }
      g.sfx('counter_success');
      run.lamps=[{x,y:hit.y-265,kind:'bomb'},{x:900-x,y:hit.y-435,kind:'missile'}];
      duration=2.3*g.difficulty.warn;
      end=g.t+duration;
      run.timeLeft=1;
      g.caption('老盾','只能接一盏！直上取泼墨，过河拿追踪弹。',duration);
      const targets=g.liveEnemies().filter(n=>n.data.contentRole==='normal' && n.y<1050).sort((a,b)=>b.y-a.y);
      for(const [i,boat] of crew.entries()){
        const target=targets[i];
        if(!target)break;
        boat.data.escortTarget=target;boat.data.escortStart=g.t;
        boat.run((function*():Co{
          yield* g.wait(ESCORT_TIME);
          if(!target.dead)g.damage(target,target.hp,target.x,target.y,true,'ink');
        })());
      }
    }
    yield;
  }
  run.resolvedAt=g.t;
  if(!run.result){
    run.result='miss';
    g.sfx('menu_back',{vol:.6});
    g.caption('青璃','灯漂远了，别追。水底有人在喊我们的名字。',2.8);
  }else{
    g.caption('青璃','听，橹声停了。水底有人在喊我们的名字。',3);
  }
  for(const boat of crew)boat.vy=145;
  yield* g.wait(1.05);
  for(const boat of crew)g.remove(boat);
  g.remove(light);
}
