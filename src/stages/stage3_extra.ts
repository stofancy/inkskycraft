import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { ordinary, aim, leave, PI, clamp } from './stage3_enemies';
export const CloudSail=ordinary('cloudsail','e_cloudsail',75,function*(e,g){e.data.weakWeapon='blue';yield* e.moveTo(e.x,280,1.5);for(let k=0;k<3;k++){g.fx.push(e.x,e.y,120*(e.x<450?1:-1),0,240);for(const n of g.liveEnemies())if(n!==e&&n.data.contentRole==='normal'&&Math.abs(n.x-e.x)<210){n.vx+=(e.x<450?1:-1)*60;n.data.windSide=e.x<450?1:-1;}g.shoot(e.x,e.y,PI/2,90,{color:'cyan',shape:'petal'});yield* e.moveBy(e.x<450?90:-90,30,1.5/g.difficulty.aggression);}yield* leave(e,g);});
export const SwordCrane=ordinary('swordcrane','e_swordcrane',20,function*(e,g){e.data.weakWeapon='red';yield* e.moveTo(e.x,170,1);for(let k=0;k<2;k++){const x=clamp(k?900-g.player.x:g.player.x);g.fx.charge(x,440+k*130,25,1,[1,.3,.2]);yield* g.wait(1);yield* e.moveTo(x,440+k*130,.7);}e.vel(PI/2,230);});
export const ThunderRay=ordinary('thunderray','e_thunderray',90,function*(e,g){e.data.weakWeapon='blue';e.data.weakLabel='流 · 断蓄雷脊';yield* e.moveTo(e.x,250,1.5);for(let k=0;k<3;k++){g.fx.charge(e.x,e.y,70,1,[.2,1,1]);yield* g.wait(1);g.laser(e.x,e.y,PI/2,{warn:1,duration:.4,width:8,color:'cyan',follow:e});yield* g.wait(2/g.difficulty.aggression);}yield* leave(e,g);});
export const MagnetRing=ordinary('magnetring','e_magnetring',70,function*(e,g){e.data.weakWeapon='purple';yield* e.moveTo(e.x,260,1.5);for(let k=0;k<3;k++){e.data.bodyPhase='吸弹';g.fx.charge(e.x,e.y,90,1,[1,.5,1]);for(let j=0;j<3;j++){const a=j*PI*2/3;g.shoot(e.x+Math.cos(a)*95,e.y+Math.sin(a)*95,a+PI,80,{color:'magenta',shape:'orb',life:4,update:b=>{if(Math.hypot(b.x-e.x,b.y-e.y)<22){b.angle=PI/2;b.speed=105;b.data.released=1;}if(!b.data.released)b.angle=Math.atan2(e.y-b.y,e.x-b.x);}});}yield* g.wait(1);e.data.bodyPhase='释弹';g.fan(e.x,e.y,PI/2,3,1.1,105,{color:'magenta',shape:'orb'});yield* e.moveBy(k%2?100:-100,30,1.4/g.difficulty.aggression);}yield* leave(e,g);});
const End:EnemyDef={sprite:'s3_node',hp:18,noCollide:true,score:150};
export const CloudSpider=ordinary('cloudspider','e_cloudspider',80,function*(e,g){e.data.weakWeapon='purple';yield* e.moveTo(e.x,230,1.5);const ns=[-90,90].map(x=>g.attach(e,End,[x,60]));ns.forEach(n=>{n.data.weakWeapon='purple';n.data.linkTo=e.id;n.data.contentRole='part';});for(let k=0;k<3;k++){if(ns.every(n=>!n.dead))g.laser(ns[0].x,ns[0].y,0,{length:180,warn:1,duration:1,width:7,color:'magenta',follow:ns[0]});yield* g.wait(2.4/g.difficulty.aggression);}yield* leave(e,g);});
export const WhaleCalf=ordinary('whalecalf','e_whalecalf',95,function*(e,g){e.data.weakWeapon='blue';yield* e.moveTo(e.x,280,1.8);for(let k=0;k<3;k++){e.data.bodyPhase='吸';g.fx.charge(e.x,e.y+20,100,1,[.2,1,1]);yield* g.wait(1);e.data.bodyPhase='吐';g.shoot(e.x,e.y+25,aim(e,g),120,{color:'cyan',shape:'big'});yield* g.wait(1.9/g.difficulty.aggression);}yield* leave(e,g);});
export const JadeShuttle=ordinary('jadeshuttle','e_jadeshuttle',18,function*(e,g){yield* e.moveTo(e.x,220,1);const x=clamp(g.player.x);g.fx.charge(x,500,24,1,[.2,1,1]);yield* g.wait(1);yield* e.moveTo(x,500,.8);g.fx.charge(e.x,e.y,22,1,[.2,1,1]);yield* g.wait(1);yield* e.moveTo(900-x,220,.8);e.vel(-PI/2,210);});
export const Balance=ordinary('balance','e_balance',200,function*(e,g){e.data.weakWeapon='red';yield* e.moveTo(e.x,240,2);for(let k=0;k<3;k++){e.angle=(k%2?1:-1)*.18;const x=e.x+(k%2?95:-95);g.fx.charge(x,e.y+60,30,1,[1,.6,.2]);yield* g.wait(1);g.laser(x,e.y+60,PI/2,{warn:1,duration:.7,width:12,color:'amber'});yield* g.wait(2/g.difficulty.aggression);}yield* leave(e,g);});
export const Lawblade=ordinary('lawblade','e_lawblade',22,function*(e,g){e.data.weakWeapon='purple';yield* e.moveTo(e.x,230,1);for(let k=0;k<2;k++){const old=clamp(g.player.x);g.fx.charge(old,570,35,1,[1,.3,.3]);yield* g.wait(1);yield* e.moveTo(old,570,.7);g.ring(e.x,e.y,4,70,{color:'magenta',shape:'orb'});yield* e.moveTo(clamp(old+180*(k?1:-1)),280,.8);}yield* leave(e,g);});
export const Sunwheel=ordinary('sunwheel','e_sunwheel',90,function*(e,g){e.data.weakWeapon='blue';yield* e.moveTo(e.x<450?110:790,300,1.5);for(let k=0;k<3;k++){e.data.bodyPhase='停轮核心';g.fx.charge(e.x,e.y,45,1,[1,.8,.2]);yield* g.wait(1);e.data.bodyPhase='滚轮';g.laser(e.x,e.y,PI/2+(e.x<450?-.18:.18),{warn:1,duration:.6,width:7,color:'amber',follow:e});yield* e.moveBy(0,65,1.3/g.difficulty.aggression);}yield* leave(e,g);});
export const STAGE3_EXTRA=[CloudSail,SwordCrane,ThunderRay,MagnetRing,CloudSpider,WhaleCalf,JadeShuttle,Balance,Lawblade,Sunwheel];

export const LightningPillar:EnemyDef={name:'引雷柱',sprite:'s3_pillar',hp:1,invulnerable:true,noCollide:true};

// 实战提示与收雷判定共用同一安全距离。只碰青线、留在红线上或落雷前阵亡均不计入。
export function* chargePillar(e:Enemy,g:G,timeout:number,warn:number,target?:Enemy):Generator<unknown,boolean,unknown> {
  e.data.weakWeapon='blue';
  e.data.cue='lightning';
  const aligned=()=>g.player.alive && Math.abs(g.player.x-e.x)<32;
  const canceled=()=>e.dead || !!target?.dead;
  yield* g.until(()=>aligned() || canceled(),timeout);
  if(!aligned() || canceled()) return false;
  e.data.weakWeapon='red';
  g.fx.charge(e.x,e.y,94,warn*g.difficulty.warn,[2,.4,.2]);
  const laser=g.laser(e.x,0,PI/2,{warn,duration:.25,width:18,color:'red'});
  let fired=false;
  try {
    yield* g.until(canceled,warn*g.difficulty.warn);
    if(canceled()) return false;
    fired=true;
    g.sfx('thunder');
    g.fx.shockwave(e.x,e.y,270,3,.5);
    g.fx.burst(e.x,e.y,32,180,[.2,1.8,2]);
    return g.player.alive && Math.abs(g.player.x-e.x)>55;
  } finally {
    if(!fired) laser.kill();
  }
}

// 保持射击路线畅通，鼓心与鳍可独立射破。阶段结束时不能遗留下一次落雷。
export function* strikePart(g:G,target:Enemy):Co {
  const pillar=g.spawn(LightningPillar,target.x,610,p=>{
    p.data.contentRole='prop';p.data.decorative=true;p.data.linkTo=target.id;
  });
  try {
    if(yield* chargePillar(pillar,g,3.3,1.3,target)){
      g.damage(target,190,target.x,target.y,false,'ink');
      g.clearBullets(true);
    }
  } finally {
    g.remove(pillar);
  }
}

// 道中引下的雷由金柱蓄存。玩家站在哪一侧，援雷就劈哪一侧，另一侧留给玩家处理。
export function* stormSupport(g:G,parts:Enemy[],label:string):Co {
  if(!g.rescued) return;
  const pillar=g.spawn(LightningPillar,450,710,p=>{
    p.data.contentRole='prop';p.data.decorative=true;p.data.weakLabel='援雷';
    p.tint=[1.8,1.25,.4];p.glow=2;
  });
  g.caption('墨鸢',`蓄雷 ${g.rescued}/5，飞到想劈的${label}那一侧！`,2.2);
  try {
    const end=g.t+2.2;
    for(;;){
      const side=g.player.x<450 ? 0 : 1;
      const target=parts[side].dead ? parts[1-side] : parts[side];
      if(target.dead) return;
      pillar.x=target.x;pillar.data.linkTo=target.id;
      if(g.t>=end){
        g.sfx('thunder');
        g.fx.shockwave(pillar.x,pillar.y,230,3,.4);
        g.fx.burst(target.x,target.y,26,210,[1.8,1.25,.35]);
        g.damage(target,50*g.rescued,target.x,target.y,true,'ink');
        g.clearBullets(true);
        return;
      }
      yield;
    }
  } finally {
    g.remove(pillar);
  }
}
