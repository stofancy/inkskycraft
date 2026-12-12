import { segDist2 } from '../core/math';
import type { Laser } from '../game/api';
import type { EnemyDef } from '../game/enemy';
import { ordinary, aim, leave, PI, clamp } from './stage3_enemies';
export const CloudSail=ordinary('cloudsail','e_cloudsail',75,function*(e,g){e.data.weakWeapon='blue';yield* e.moveTo(e.x,280,1.5);for(let k=0;k<3;k++){g.fx.push(e.x,e.y,120*(e.x<450?1:-1),0,240);for(const n of g.liveEnemies())if(n!==e&&n.data.contentRole==='normal'&&Math.abs(n.x-e.x)<210){n.vx+=(e.x<450?1:-1)*60;n.data.windSide=e.x<450?1:-1;}g.shoot(e.x,e.y,PI/2,90,{color:'cyan',shape:'petal'});yield* e.moveBy(e.x<450?90:-90,30,1.5/g.difficulty.aggression);}yield* leave(e,g);});
export const SwordCrane=ordinary('swordcrane','e_swordcrane',20,function*(e,g){
  e.data.weakWeapon='red';
  const flank=e.data.formation==='scales' ? (e.x<450 ? -120 : 120) : 0;
  yield* e.moveTo(e.x,170,1);
  for(let k=0;k<2;k++){
    const x=clamp((k ? 900-g.player.x : g.player.x)+flank);
    g.fx.charge(x,440+k*130,25,1,[1,.3,.2]);
    yield* g.wait(1);
    yield* e.moveTo(x,440+k*130,.7);
  }
  e.vel(PI/2,230);
});
export const ThunderRay=ordinary('thunderray','e_thunderray',90,function*(e,g){e.data.weakWeapon='blue';e.data.weakLabel='流 · 断蓄雷脊';yield* e.moveTo(e.x,250,1.5);for(let k=0;k<3;k++){g.fx.charge(e.x,e.y,70,1,[.2,1,1]);yield* g.wait(1);g.laser(e.x,e.y,PI/2,{warn:1,duration:.4,width:8,color:'cyan',follow:e});yield* g.wait(2/g.difficulty.aggression);}yield* leave(e,g);});
export const MagnetRing=ordinary('magnetring','e_magnetring',70,function*(e,g){e.data.weakWeapon='purple';yield* e.moveTo(e.x,260,1.5);for(let k=0;k<3;k++){e.data.bodyPhase='吸弹';g.fx.charge(e.x,e.y,90,1,[1,.5,1]);for(let j=0;j<3;j++){const a=j*PI*2/3;g.shoot(e.x+Math.cos(a)*95,e.y+Math.sin(a)*95,a+PI,80,{color:'magenta',shape:'orb',life:4,update:b=>{if(Math.hypot(b.x-e.x,b.y-e.y)<22){b.angle=PI/2;b.speed=105;b.data.released=1;}if(!b.data.released)b.angle=Math.atan2(e.y-b.y,e.x-b.x);}});}yield* g.wait(1);e.data.bodyPhase='释弹';g.fan(e.x,e.y,PI/2,3,1.1,105,{color:'magenta',shape:'orb'});yield* e.moveBy(k%2?100:-100,30,1.4/g.difficulty.aggression);}yield* leave(e,g);});
const End:EnemyDef={sprite:'s3_node',hp:18,noCollide:true,score:150};
// 双端先在高处织网，然后一起向下压。任何一端被打破，警告与实线同时消失。
export const CloudSpider=ordinary('cloudspider','e_cloudspider',80,function*(e,g){
  e.data.weakWeapon='purple';
  yield* e.moveTo(e.x,230,1.5);
  const ends=[-90,90].map(x=>g.attach(e,End,[x,60]));
  for(const n of ends){
    n.data.weakWeapon='purple';n.data.linkTo=e.id;n.data.contentRole='part';
  }
  const broken=()=>ends.some(n=>n.dead);
  const web=g.laser(ends[0].x,ends[0].y,0,{length:180,warn:1.3,duration:2.8,width:8,color:'magenta',follow:ends[0]});
  try{
    yield* g.until(broken,1.3*g.difficulty.warn);
    while(!broken() && e.y<885 && !web.dead){
      e.vy=265;
      yield;
    }
  }finally{
    web.kill();
    e.stop();
  }
  yield* e.moveTo(e.x<450 ? -160 : 1060,120,1.5);
  if(!e.dead)g.remove(e);
});

export const WhaleCalf=ordinary('whalecalf','e_whalecalf',95,function*(e,g){e.data.weakWeapon='blue';yield* e.moveTo(e.x,280,1.8);for(let k=0;k<3;k++){e.data.bodyPhase='吸';g.fx.charge(e.x,e.y+20,100,1,[.2,1,1]);yield* g.wait(1);e.data.bodyPhase='吐';g.shoot(e.x,e.y+25,aim(e,g),120,{color:'cyan',shape:'big'});yield* g.wait(1.9/g.difficulty.aggression);}yield* leave(e,g);});
export const JadeShuttle=ordinary('jadeshuttle','e_jadeshuttle',18,function*(e,g){yield* e.moveTo(e.x,220,1);const x=clamp(g.player.x);g.fx.charge(x,500,24,1,[.2,1,1]);yield* g.wait(1);yield* e.moveTo(x,500,.8);g.fx.charge(e.x,e.y,22,1,[.2,1,1]);yield* g.wait(1);yield* e.moveTo(900-x,220,.8);e.vel(-PI/2,210);});
// 画笔每 16 像素补点，快速拖画只收到首尾两个事件时也能截断金线。
const BEAM_LENGTH=1600;
function contact(beam:Laser,pts:readonly number[],from:number){
  const {x,y,angle}=beam;
  const ex=x+BEAM_LENGTH*Math.cos(angle),ey=y+BEAM_LENGTH*Math.sin(angle);
  for(let j=from;j<pts.length;j+=2){
    if(segDist2(pts[j],pts[j+1],x,y,ex,ey)<=16**2)return j;
  }
  return -1;
}

// 秤盘压下时锁定当前航路和靠近场心的一条邻道。预警、攻击、截断共用同一条固定线段。
export const Balance=ordinary('balance','e_balance',200,function*(e,g){
  e.data.weakWeapon='red';
  e.scaleX=e.scaleY=1.4;
  g.caption('朱雀','横移躲开金线，或一笔划断两条！',2.8);
  yield* e.moveTo(580,210,.48);
  for(let k=0;k<2;k++){
    const side=g.player.x<450 ? -1 : 1;
    yield* e.tween('angle',side*.28,.22);
    const x=g.player.x,y=Math.max(e.y+360,g.player.y);
    const beams=[side,-side].map((s,i)=>{
      const origin=e.local(s*40,36);
      const target=x-i*side*245;
      const a=Math.atan2(y-origin.y,target-origin.x);
      return g.laser(origin.x,origin.y,a,{length:BEAM_LENGTH,warn:1.2,duration:.65,width:13,color:'amber'});
    });
    // 不复用金线出现前的旧笔迹，也不把先后两笔合起来。
    const pending=g.brush.pts,offset=pending.length;
    let last=g.brush.released;
    try{
      while(!e.sealed && beams.some(b=>!b.dead)){
        const pts=g.brush.released;
        if(pts!==last){
          last=pts;
          const contacts=beams.map(b=>contact(b,pts,pts===pending?offset:0));
          if(contacts.every(j=>j>=0)){
            for(const j of contacts)g.fx.burst(pts[j],pts[j+1],10,120,[1.8,1,.35]);
            g.sfx('slash');
            g.fx.shockwave(e.x,e.y,230,4,.4);
            g.caption('','金线已断 · 天秤击破',1.4);
            g.damage(e,e.hp,e.x,e.y,true,'ink');
            return;
          }
        }
        yield;
      }
    }finally{
      for(const b of beams)b.kill();
    }
    if(k===0)yield* e.moveTo(320,225,.65/g.difficulty.aggression,'inOutQuad');
  }
  e.vel(-PI/2,365);
});
export const Lawblade=ordinary('lawblade','e_lawblade',22,function*(e,g){e.data.weakWeapon='purple';yield* e.moveTo(e.x,230,1);for(let k=0;k<2;k++){const old=clamp(g.player.x);g.fx.charge(old,570,35,1,[1,.3,.3]);yield* g.wait(1);yield* e.moveTo(old,570,.7);g.ring(e.x,e.y,4,70,{color:'magenta',shape:'orb'});yield* e.moveTo(clamp(old+180*(k?1:-1)),280,.8);}yield* leave(e,g);});
export const Sunwheel=ordinary('sunwheel','e_sunwheel',90,function*(e,g){e.data.weakWeapon='blue';yield* e.moveTo(e.x<450?110:790,300,1.5);for(let k=0;k<3;k++){e.data.bodyPhase='停轮核心';g.fx.charge(e.x,e.y,45,1,[1,.8,.2]);yield* g.wait(1);e.data.bodyPhase='滚轮';g.laser(e.x,e.y,PI/2+(e.x<450?-.18:.18),{warn:1,duration:.6,width:7,color:'amber',follow:e});yield* e.moveBy(0,65,1.3/g.difficulty.aggression);}yield* leave(e,g);});
export const STAGE3_EXTRA=[CloudSail,SwordCrane,ThunderRay,MagnetRing,CloudSpider,WhaleCalf,JadeShuttle,Balance,Lawblade,Sunwheel];

export { chargePillar, LightningPillar, stormSupport, strikePart } from './stage3_storm';
