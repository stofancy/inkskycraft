// 河口追逐。潮梭一侧的浪已经推出，截断领梭只会收掉另一岸尚未推出的浪。
import { clamp } from '../core/math';
import type { Co, G, Laser } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { STAGE2_ENEMIES } from './stage2_enemies';
import { intercept, type Escort } from './stage2_rescue';

type Kind=keyof typeof STAGE2_ENEMIES;
type Prize='p'|'bomb'|'missile';
export interface ChaseWave {
  bodies:number;
  main:Kind;
  leader:Kind;
  chase:number;
  prize?:Prize;
}
export function chaseWave(bodies:number,main:Kind,leader:Kind,chase:number,prize?:Prize):ChaseWave{
  return {bodies,main,leader,chase,prize};
}

export const GATE={half:94,y:665,depth:70} as const;
export interface ShoalRun {
  leader:Enemy;
  side:number;
  x:number;
  start:number;
  warning:number;
  duration:number;
  prize:Prize;
  open:boolean;
  claimedAt:number;
  wakes:Laser[];
}
const post:EnemyDef={sprite:'s2_node',hp:1,noCollide:true,invulnerable:true};

function rider(g:G,kind:Kind,x:number,y:number):Enemy {
  return g.spawn({...STAGE2_ENEMIES[kind],ai:undefined},x,y,e=>{
    e.data.contentRole='normal';
    e.data.enemyType=kind;
  });
}

// 分两批从侧岸掠过。护航机有机身判定，但不会在下游盘旋、叠加上一轮的瞄准弹。
function* escorts(g:G,w:ChaseWave,side:number,fleet:Enemy[],clearBank:boolean):Co{
  const n=Math.round(w.bodies*g.difficulty.quantity)-1;
  const group=Math.ceil(n/2);
  yield* g.wait(.24);
  for(let i=0;i<n;i++){
    const j=i%group;
    const d=i<group || clearBank ? side : -side;
    const y=(i<group?60:120)+j*58;
    const e=rider(g,w.main,450+d*(476+j*12),y);
    fleet.push(e);
    if(clearBank){
      e.vx=-d*155;
      e.vy=125;
    }else{
      e.vx=-d*(305+j*12);
      e.vy=80;
    }
    if(i+1<n)yield* g.wait(i+1===group ? .57 : .115);
  }
}

function wake(g:G,side:number,delay:number):Laser{
  // 两股浪在当前机位高度的河心相交。出场时就锁定，预警后不再追着战机转向。
  const x=450+side*348, y=214, dy=1010;
  const dx=(450-x)*dy/(clamp(g.player.y,850,1050)-y);
  return g.laser(x,y,Math.atan2(dy,dx),{length:Math.hypot(dx,dy),width:12,warn:delay,duration:.39,color:'red'});
}

function* sprint(g:G,w:ChaseWave,leader:Enemy,fleet:Enemy[],prize:Prize):Co {
  const side=w.chase;
  const delay=prize==='p'?1.95:prize==='missile'?1.7:1.48;
  const warning=delay*g.difficulty.warn;
  const run:ShoalRun={
    leader,side,x:450-side*201,start:g.t,warning,duration:warning+1.6,
    prize,open:false,claimedAt:0,wakes:[wake(g,side,delay),wake(g,-side,delay+.16)],
  };
  const posts=[-1,1].map(d=>g.spawn(post,run.x+d*GATE.half,GATE.y,n=>{
    n.data.decorative=true;n.data.contentRole='prop';n.scaleX=n.scaleY=.78;
  }));
  posts[0].data.cue='shoalRun';posts[0].data.race=run;
  g.caption('青璃',prize==='p' ? '击落领梭，穿金门抢近道。红浪来了，往青旗那侧躲！'
    : prize==='missile' ? '换岸了，过金门拿追踪弹！' : '最后一道浪，抢到近道就有泼墨！',3);
  // 梭身从水下探出。现身后才可射击，入水的泡沫和尾浪给出提前量。
  leader.data.decorative=leader.invulnerable=true;
  leader.alpha=.45;
  leader.scaleX=leader.scaleY=1.35;
  let lastSpray=false;
  while(g.t-run.start<run.duration || (run.claimedAt && g.t-run.claimedAt<.78)){
    const t=g.t-run.start;
    if(!leader.dead && !leader.sealed){
      if(leader.invulnerable && t>=.62){
        leader.data.decorative=leader.invulnerable=false;
        leader.alpha=1;leader.glow=1.55;
        g.fx.burst(leader.x,leader.y,14,132,[.43,1.2,1.5]);
      }
      leader.vx=-side*(t<1.8?266:352);
      leader.vy=88+80*Math.sin(3*t);
      leader.angle=Math.atan2(leader.vy,leader.vx)+Math.PI/2;
    }
    if(!run.open && t<=run.warning && (leader.hp<=0 || leader.sealed>0)){
      run.open=true;
      run.wakes[1].kill();
      g.sfx('counter_success',{vol:.6});
      for(const n of posts) {
        n.glow=2;
        g.fx.burst(n.x,n.y,12,115,[1.7,1.2,.5]);
      }
    }
    if(run.open && !run.claimedAt && g.player.alive &&
        Math.abs(g.player.x-run.x)<=GATE.half && Math.abs(g.player.y-GATE.y)<=GATE.depth){
      run.claimedAt=g.t;
      run.wakes[0].kill();
      g.clearBullets(true);
      g.fx.shockwave(run.x,GATE.y,330,6,.5);
      g.scrollSpeed(310,.25);
      g.drop(prize,g.player.x,g.player.y);
      for(const n of fleet)if(!n.dead){n.vy=-300;n.vx*=1.8;}
      g.sfx('powerup');
    }
    if(run.claimedAt && g.t-run.claimedAt>.78 && t>1.86)break;
    // 最后的尾浪只在江面上游横切，接入后面的金灯消弹。错过莲灯也不会追到玩家身后。
    if(prize==='bomb' && !lastSpray && !run.claimedAt && t>run.duration-.57){
      lastSpray=true;
      g.fan(150,255,.38,7,.64,245,{shape:'rice',color:'cyan',life:2.7});
    }
    yield;
  }
  for(const n of posts)g.remove(n);
  for(const l of run.wakes)l.kill();
}

// 从岸外滑进原航线。靠岸时可被射中，船头到位以后才撞机、瞄准和开火。
function* enterChannel(g:G,w:ChaseWave,leader:Enemy,escort?:Escort):Co{
  const side=w.chase;
  const approach=.65;
  leader.def.noCollide=true; // rider 为每艘船独立复制定义。
  yield* leader.moveTo(450+side*(269-166*approach),183+(leader.def.ground?140:84)*approach,approach,'outQuad');
  leader.def.noCollide=false;
  leader.vx=-side*166;
  leader.vy=leader.def.ground ? 0 : 84;
  if(w.leader==='mirrorfish'){
    g.laser(leader.x,leader.y,g.aim(leader.x,leader.y),{warn:1.28,duration:.42,width:12,color:'cyan',follow:leader});
  }else{
    const narrow=w.leader==='taxcrab';
    const angle=narrow && escort ? Math.PI/2 : g.aim(leader.x,leader.y);
    g.fan(leader.x,leader.y,angle,narrow?7:5,narrow?.86:.66,350,{shape:'crystal',color:'cyan',life:3.64});
  }
}

// 船工若已救下，会先断去一边的封锁。拦截和入场同时开始。
function* cross(g:G,w:ChaseWave,leader:Enemy,fleet:Enemy[],escort?:Escort):Co{
  if(w.leader==='mirrorfish' && escort)g.fork(intercept(g,escort,leader));
  leader.run(enterChannel(g,w,leader,escort));
  const count=Math.round(w.bodies*g.difficulty.quantity);
  yield* g.until(()=>fleet.length===count && fleet.every(e=>e.dead) && !g.bulletCount(),3.7);
}

export function* chase(g:G,w:ChaseWave,escort?:Escort):Co{
  const side=w.chase;
  g.scrollSpeed(w.prize?175:140,.5);
  const leader=rider(g,w.leader,450+side*(w.prize?348:520),w.prize?214:183);
  const fleet=[leader];
  g.fork(escorts(g,w,side,fleet,!!escort && w.leader==='taxcrab'));
  if(w.prize)yield* sprint(g,w,leader,fleet,w.prize);
  else yield* cross(g,w,leader,fleet,escort);
  for(const e of fleet)if(!e.dead){
    e.vx*=2;
    e.run(e.tween('alpha',0,.24));
    e.data.decorative=true;
  }
  yield* g.wait(.24);
  for(const e of fleet)if(!e.dead)g.remove(e);
}
