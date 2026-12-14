import { extractLoops, pointInPoly, segDist2 } from '../core/math';
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';

// 与雷线画面共用逻辑像素，判定取机心。光束满宽时 World.collide 使用 width × .6 加机心半径。
export const STORM={half:26,linkRadius:65,sealRadius:100} as const;
// 鳍拍下时卷回的浪尖。转速与弹速同乘难度系数，预告的圆弧在各难度下都成立。
export const FIN_WAVE={speed:360,turn:.24,angle:.34,spread:.44,count:6} as const;
const width=(STORM.half-3.2)/.6;
export type Storm='single'|'fork'|'link'|'relay'|'seal';
const lanes:Record<Storm,number[]>={
  single:[650],fork:[230,670],link:[250,650],relay:[230,670],seal:[450],
};
export const LightningPillar:EnemyDef={name:'引雷柱',sprite:'s3_pillar',hp:1,invulnerable:true,noCollide:true};

function pillar(g:G,x:number,y:number):Enemy {
  return g.spawn(LightningPillar,x,y,p=>{
    p.data.contentRole='prop';
    p.data.decorative=true;
  });
}

function contact(pts:readonly number[],lines:number[],y:number):number{
  let bits=0;
  for(let i=2;i<pts.length && bits!==3;i+=2){
    for(let j=0;j<lines.length;j++){
      if(segDist2(lines[j],y,pts[i-2],pts[i-1],pts[i],pts[i+1])<=STORM.linkRadius**2)bits|=1<<j;
    }
  }
  return bits;
}

// 只接受这次提示后松手的那一笔，仍在运笔时同步更新两端点和闭环预览。
function* connect(g:G,p:Enemy,kind:'link'|'seal'):Generator<unknown,boolean,unknown>{
  let end=g.t+7;
  let seen=g.brush.released;
  let retry=true;
  g.player.ink=Math.max(g.player.ink,.8);
  while(g.t<end){
    p.data.remaining=end-g.t;
    const released=seen!==g.brush.released;
    const stroke=released ? g.brush.released : g.brush.pts;
    if(kind==='link'){
      p.data.linked=contact(stroke,p.data.lines,p.y);
      p.data.ready=p.data.linked===3;
    }else{
      p.data.ready=extractLoops(stroke).some(loop=>pointInPoly(p.x,p.y,loop));
    }
    if(released){
      seen=g.brush.released;
      if(p.data.ready && g.player.alive)return true;
      if(retry){end+=2;retry=false;}
      g.player.ink=Math.max(.65,g.player.ink);
      g.caption('墨鸢',kind==='link' ? '一笔划过两个柱心，中间别松手。' : '把金芯圈在里面，划回起点再松手。',2.5);
    }
    yield;
  }
  return false;
}

function* enter(g:G,p:Enemy,timeout:number,target?:Enemy):Generator<unknown,boolean,unknown>{
  const end=g.t+timeout;
  // 出场时机心恰好压在线上，先给半秒看清选项。主动飞进任一条线则立刻响应。
  const lineUnderPlayer=()=>(p.data.lines as number[]).find(x=>Math.abs(g.player.x-x)<=STORM.half);
  if(lineUnderPlayer()!==undefined){
    yield* g.until(()=>lineUnderPlayer()===undefined || p.dead || !!target?.dead,.55);
  }
  while(g.t<end && !target?.dead && !p.dead){
    p.data.remaining=end-g.t;
    const x=lineUnderPlayer();
    if(g.player.alive && x!==undefined){
      p.x=x;
      p.data.lines=[x];
      return true;
    }
    yield;
  }
  return false;
}

// 预警结束后保留一个极短的放电窗口。亮红时重新穿线、站在原地和阵亡都不算撤出。
function* discharge(g:G,p:Enemy,warn:number,target?:Enemy):Generator<unknown,boolean,unknown>{
  const lines:number[]=p.data.lines;
  p.data.weakWeapon='red';
  const beams=lines.map(x=>g.laser(x,0,Math.PI/2,{warn,duration:.14,width,color:'red'}));
  // World 在这一帧更新光束时就会累加 dt，提示进度和撤离采样也从同一帧起算。
  const start=g.t-g.dt, delay=warn*g.difficulty.warn;
  let clear=true;
  let struck=false;
  try {
    while(g.t<start+delay+.14){
      if(p.dead || target?.dead)return false;
      const elapsed=g.t-start;
      p.data.remaining=Math.max(0,delay-elapsed);
      p.data.progress=Math.min(1,elapsed/delay);
      if(elapsed>=delay){
        if(!struck){
          struck=true;
          g.sfx('thunder');g.bgFlash(.22);
          for(const x of lines)g.fx.burst(x,p.y,18,170,[.25,1.5,2]);
        }
        if(!g.player.alive || lines.some(x=>Math.abs(g.player.x-x)<=STORM.half))clear=false;
      }
      yield;
    }
    return clear && g.player.alive && !target?.dead;
  } finally {
    for(const beam of beams)beam.kill();
  }
}

function prepare(p:Enemy,storm:Storm,lines:number[],step=1){
  p.data.cue='lightning';p.data.storm=storm;
  p.data.lines=lines;p.data.step=step;
  p.data.progress=0;p.data.weakWeapon='blue';
}

export function* chargePillar(p:Enemy,g:G,timeout:number,warn:number,target?:Enemy):Generator<unknown,boolean,unknown>{
  prepare(p,'single',[p.x]);
  if(!(yield* enter(g,p,timeout,target)))return false;
  return yield* discharge(g,p,warn,target);
}

// 鼓心与鳍可独立射破，余下的预警和雷柱随目标或阶段一起撤走。
export function* strikePart(g:G,target:Enemy):Generator<unknown,boolean,unknown> {
  const p=pillar(g,target.x,610);
  p.data.linkTo=target.id;
  try {
    if(yield* chargePillar(p,g,3.3,1.3,target)){
      g.damage(target,190,target.x,target.y,false,'ink','mechanism');
      g.clearBullets(true);
      return true;
    }
    return false;
  } finally {
    g.remove(p);
  }
}

const hints:Record<Storm,string>={
  single:'飞进右边的青线。变红就横移，等雷落下再回来。',
  fork:'选一条青线引雷，左边取火力，右边补泼墨。',
  link:'一笔连起两座雷柱，留在中间避雷。',
  relay:'先引左雷，再接右雷。每次变红都要离开。',
  seal:'圈住金芯，再横移避开落雷！',
};
const warning:Record<Storm,number>={single:1.5,fork:1.15,link:1.35,relay:.95,seal:1.2};

// 雷阵中的守卫与柱心对齐。预留读图时间，之后才由守卫缓慢射击。
function guard(g:G,def:EnemyDef,x:number,index:number):Enemy{
  const n=g.spawn({...def,ai:undefined},x,-45,e=>{
    e.data.contentRole='normal';e.data.encounter=index;
  });
  n.run((function*():Co{
    yield* n.moveTo(x,225,.85);
    yield* g.wait(2);
    while(n.vy>=0){
      g.fan(n.x,n.y,g.aim(n.x,n.y),3,.85,115,{shape:'rice',color:'cyan'});
      yield* g.wait(2.5/g.difficulty.aggression);
    }
  })());
  return n;
}

export function* stormEncounter(g:G,kind:Storm,guards:EnemyDef[],index:number):Co {
  const tracks=lanes[kind];
  const enemies=guards.map((def,i)=>guard(g,def,tracks[i],index));
  const count=kind==='relay' ? 2 : 1;
  let success=true;
  g.caption('墨鸢',hints[kind],5);
  for(let i=0;i<count;i++){
    const lines=kind==='relay' ? [tracks[i]] : tracks;
    const p=pillar(g,lines[0],560);
    const other=lines.length>1 ? pillar(g,lines[1],560) : undefined;
    prepare(p,kind,lines,i+1);
    if(kind==='seal'){p.glow=1.8;p.tint=[1.65,1.2,.5];}
    if(i===1)g.caption('墨鸢','左雷落下了，接右边！',2.4);
    try {
      const ready=kind==='link'||kind==='seal'
        ? yield* connect(g,p,kind)
        : yield* enter(g,p,kind==='relay'?4.5:6);
      if(!ready){success=false;break;}
      if(kind==='fork' && other)g.remove(other);
      if(!(yield* discharge(g,p,warning[kind]))){success=false;break;}
      for(const n of enemies){
        if(!n.dead && p.data.lines.includes(n.x)){
          g.fx.burst(n.x,n.y,16,145,[.4,1.5,2]);
          g.damage(n,n.hp,n.x,n.y,true,'ink');
        }
      }
      g.clearBullets(true);
      // 选中的奖品跟随撤出后的战机，避免离开红线反而漏接补给。
      if(kind==='fork')g.drop(p.x<450?'p':'bomb',g.player.x,g.player.y-72);
      else if(i===count-1)g.drop('ink',p.x,615);
    } finally {
      if(other&&!other.dead)g.remove(other);
      g.remove(p);
    }
  }
  if(success){
    g.recordRescue();
    g.bg(5,g.rescued,.65);
    g.sfx('boss:light_street');
    g.caption('',g.rescued===5 ? '五街齐亮 · 援雷传向两侧' : `蓄雷 ${g.rescued}/5 · 下城又亮起一条街`,2.2);
  }else{
    g.caption('墨鸢','这道雷散了。我们继续走。',2.2);
  }
  if(!success && enemies.some(n=>!n.dead)){
    yield* g.until(()=>enemies.every(n=>n.dead),2.5);
    for(const n of enemies)if(!n.dead)n.vel(-Math.PI/2,320);
  }
}

// 支援沿玩家选择的一侧落下。五条街全亮后，余电会传给另一侧仍在活动的部件。
export function* stormSupport(g:G,parts:Enemy[],label:string,interrupt?:(part:Enemy)=>void):Co {
  if(!g.rescued)return;
  const p=pillar(g,450,710);
  p.data.cue='stormAid';
  // 选边沿用雷柱的计时。画面上的援雷直接从已点亮的屋脊升起。
  p.alpha=p.glow=0;
  g.caption('墨鸢',interrupt ? `飞到一侧，街灯会引雷打断${label}！` : '飞到一侧，借街灯引雷劈锤！',1.8);
  try {
    const start=g.t;
    for(;;){
      const side=g.player.x<450 ? 0 : 1;
      const target=parts[side].dead ? parts[1-side] : parts[side];
      if(target.dead)return;
      p.x=target.x;p.data.target=target;
      p.data.progress=Math.min(1,(g.t-start)/1.8);
      if(p.data.progress===1){
        g.sfx('thunder');
        g.fx.shockwave(target.x,target.y,210,3,.4);
        g.fx.burst(target.x,target.y,26,210,[1.8,1.25,.35]);
        // 正击必定截招。五街连锁只追加伤害，另一侧要靠玩家击破或画圈拦下。
        interrupt?.(target);
        g.damage(target,50*g.rescued,target.x,target.y,true,'ink','relief');
        g.clearBullets(true);
        const other=parts.find(n=>n!==target&&!n.dead);
        if(g.rescued===5 && other){
          p.data.origin={x:target.x,y:target.y};
          p.data.target=other;
          yield* p.moveTo(other.x,p.y,.28);
          if(!other.dead){
            g.fx.burst(other.x,other.y,18,155,[1.8,1.25,.35]);
            g.damage(other,90,other.x,other.y,true,'ink','relief');
          }
        }
        return;
      }
      yield;
    }
  } finally {
    g.remove(p);
  }
}
