import type { G } from '../game/api';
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

// 道中与首领共用进线、变红、撤离的时序。雷柱提前消失时同步撤销预警。
export function* chargePillar(e: Enemy, g: G, timeout: number, warn: number): Generator<unknown, boolean, unknown> {
  e.data.weakWeapon='blue';
  e.data.cue='lightning';
  const aligned=()=>g.player.alive && Math.abs(g.player.x-e.x)<32;
  yield* g.until(aligned,timeout);
  if(!aligned() || e.dead) return false;
  e.data.weakWeapon='red';
  g.fx.charge(e.x,e.y,94,warn*g.difficulty.warn,[2,.4,.2]);
  g.caption('墨鸢','快离开红线！',2);
  const laser=g.laser(e.x,0,PI/2,{warn,duration:.25,width:18,color:'red'});
  try {
    yield* g.wait(warn*g.difficulty.warn);
  } finally {
    if(e.dead) laser.kill();
  }
  if(e.dead) return false;
  g.sfx('thunder');
  g.fx.shockwave(e.x,e.y,270,3,.5);
  g.fx.burst(e.x,e.y,32,180,[.2,1.8,2]);
  return true;
}

export const LightningPillar:EnemyDef={
  name:'引雷柱',sprite:'s3_pillar',hp:75,noCollide:true,score:400,drops:'ink',
  *ai(e,g){
    e.data.contentRole='prop';
    e.data.weakLabel='靠近引雷后离开';
    if(yield* chargePillar(e,g,4,1)){
      for(const n of g.liveEnemies()){
        if(n.data.bodyPhase==='fin' && Math.abs(n.x-e.x)<160) g.damage(n,180,n.x,n.y,false,'ink');
      }
    }
    g.remove(e);
  },
};
