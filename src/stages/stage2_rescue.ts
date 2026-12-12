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
        if (hit !== undefined && g.player.alive) { cut = hit; break; }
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
  const lock=g.spawn(Mooring,450,515,n=>{
    n.data.contentRole='prop';n.data.decorative=true;
    n.data.cue='riverSeal';n.data.linkTo=boat.id;n.data.weakLabel='锁芯';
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
function* pursuit(g:G,boat:Enemy):Generator<unknown,boolean,unknown>{
  const chasers=[220,680].map(x=>g.spawn(Chaser,x,315,n=>{
    n.data.contentRole='normal';n.data.enemyType='netspider';
    n.data.weakWeapon='purple';n.data.weakLabel='收网';n.data.linkTo=boat.id;
    n.vx=x<450 ? 16 : -16;n.vy=34;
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
  g.clearBullets(true);
  g.sfx('counter_success');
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
  g.caption('老盾',`救出 ${g.rescued}/4 艘！船工替你打通${side<0?'左':'右'}岸。`,3);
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
