import { segDist2 } from '../core/math';
import type { Co, G, Laser } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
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
// 日轮横过天穹。第一发锁住起手位置，打掉日轮就能阻止对岸的第二轮扇射。
export const Sunwheel=ordinary('sunwheel','e_sunwheel',90,function*(e,g){
  e.data.weakWeapon='blue';
  yield* e.moveTo(e.x,205,.42);
  fire(e,g,g.aim(e.x,e.y),430);
  yield* e.moveTo(900-e.x,295,1.85,'inOutQuad');
  if(g.player.y>e.y+220)g.fan(e.x,e.y,g.aim(e.x,e.y),4,.65,335,{shape:'petal',color:'amber'});
  e.vel(-PI/2,450);
});
export const STAGE3_EXTRA=[CloudSail,SwordCrane,ThunderRay,MagnetRing,CloudSpider,WhaleCalf,JadeShuttle,Balance,Lawblade,Sunwheel];

// 雷公之后的守军在入场时布阵。金圈沿用第二幕领队标记，击落或封住即可打断。
export type GuardPass='coil'|'gate'|'sunrise'|'sunset'|'ray'|'drum';

function fire(e:Enemy,g:G,angle:number,speed:number){
  // 抢到高位的玩家不吃贴脸弹。已离膛的弹沿原航路直行。
  if(e.dead || e.sealed || e.y<65 || g.player.y<e.y+220)return;
  g.shoot(e.x,e.y,angle,speed,{color:'cyan',shape:'crystal',size:10});
}

// 封印会暂停敌人自己的协程。由关卡监视炮手，封住但未击破时也能当帧熄火。
function* channel(g:G,e:Enemy,kind:'gate'|'ray'):Co{
  e.run(e.moveTo(e.x,205,.42));
  yield* g.until(()=>e.y>=205||e.dead||e.sealed>0);
  if(e.dead||e.sealed){
    e.data.cue=undefined;
    return;
  }
  if(kind==='gate'){
    // 两列炮火向外展开，中间始终能穿过。每门炮单独可拆。
    const guns=[-1,1].map(side=>{
      const gun=g.attach(e,End,[side*65,65]);
      gun.data.weakWeapon='red';gun.data.contentRole='part';gun.data.linkTo=e.id;
      return gun;
    });
    const beams=guns.map(gun=>g.laser(gun.x,gun.y,PI/2+(gun.x<450 ? .14 : -.14),
      {follow:gun,warn:1.05,duration:1.05,width:15,color:'amber'}));
    yield* g.until(()=>e.dead||e.sealed>0||guns.every(n=>n.dead||n.sealed),1.05*g.difficulty.warn+1.05);
    for(const b of beams)b.kill();
  }else if(g.player.alive){
    const {x,y}=g.player,warn=.98,duration=.35;
    const mark=e.data.mark={x,y,elapsed:0,warn:warn*g.difficulty.warn};
    const beam=g.laser(e.x,e.y,g.aim(e.x,e.y),{follow:e,warn,duration,width:16,color:'red'});
    while(!e.dead && !e.sealed && mark.elapsed<mark.warn+duration){
      mark.elapsed+=g.dt;
      yield;
    }
    beam.kill();
    e.data.mark=undefined;
  }
  e.data.cue=undefined;
  e.vel(-PI/2,450);
}

function* command(g:G,e:Enemy,kind:'coil'|'drum',group:Enemy[]):Co{
  yield* e.moveTo(e.x,205,.42);
  if(kind==='coil'){
    // 悬在磁环外缘的紫珠在蓄力时仍依附领队。放出后方向固定。
    const n=1+Math.round(2*g.difficulty.intelligence);
    for(let beat=0;beat<2;beat++){
      const aim=g.aim(e.x,e.y);
      if(g.player.y>e.y+225)for(let j=-n;j<=n;j++){
        const a=aim+j*.21;
        g.shoot(e.x+Math.cos(a)*100,e.y+Math.sin(a)*100,a,370,{
          shape:'orb',color:'magenta',size:12,delay:.54*g.difficulty.warn,
          update:b=>{
            if(e.dead||e.sealed)return false;
            if(b.age>b.delay)b.update=undefined;
          },
        });
      }
      yield* g.wait(1.24*g.difficulty.warn);
    }
  }else{
    for(let beat=0;beat<2;beat++){
      const delay=(beat ? .58 : .37)*g.difficulty.warn;
      g.fx.charge(e.x,e.y,44,delay,[1,.65,.2]);
      yield* g.wait(delay);
      g.sfx('enemy_shot_big');
      g.fx.shockwave(e.x,e.y,185,4,.32);
      for(const n of group)fire(n,g,g.aim(n.x,n.y),380);
      yield* g.wait(.5);
    }
  }
  e.data.cue=undefined;
  e.vel(-PI/2,450);
}

function* escort(g:G,e:Enemy,kind:GuardPass,side:number,rank:number,head:Enemy):Co{
  const sun=kind==='sunrise'||kind==='sunset';
  const x=sun ? e.x : 450+side*(290-rank*70);
  yield* e.moveTo(x,kind==='drum'?310:275,.46);
  if(kind==='drum'){
    yield* g.until(()=>head.dead||head.sealed>0||head.vy<0,2.45);
  }else if(sun){
    // 初升时金雨直落，日暮从右向左斜铺，右岸逐渐放空。
    const angle=PI/2+(kind==='sunset' ? .22 : 0);
    if(g.player.y>e.y+220)g.shoot(x,e.y,angle,445,{shape:'needle',size:13,color:'amber'});
  }else if(kind==='gate'){
    fire(e,g,PI/2,390);
  }else if(kind==='ray'){
    // 雷鳐中断后，后两排失去点名，只能沿各自的航路直射。
    const angle=rank>0&&(head.dead||head.sealed) ? PI/2 : g.aim(e.x,e.y);
    fire(e,g,angle,410);
  }else if(side===(rank%2 ? -1 : 1)&&!head.dead&&!head.sealed){
    fire(e,g,g.aim(e.x,e.y),350);
  }
  yield* e.moveBy(-side*115,105,.53);
  e.vel(-PI/2+side*.62,480);
}

export function* skyGuard(g:G,kind:GuardPass,count:number,leader:EnemyDef,
  wings:[EnemyDef,EnemyDef],index:number):Co{
  const group:Enemy[]=[];
  const sun=kind==='sunrise'||kind==='sunset';
  const dir=sun ? (kind==='sunrise' ? -1 : 1) : (g.player.x<450 ? 1 : -1);
  const x=kind==='gate'||kind==='drum' ? 450 : 450+dir*(sun ? 315 : 200);
  function spawn(def:EnemyDef,x:number){
    const n=g.spawn(def,x,-55,e=>{
      e.data.contentRole='normal';
      e.data.encounter=index;e.data.formation=kind;
    });
    group.push(n);
    return n;
  }
  const head=spawn(sun ? leader : {...leader,ai:undefined},x);
  if(!sun){
    head.data.weakWeapon=kind==='coil'||kind==='drum'?'purple':'blue';
    head.data.cue='lockOn';
    if(kind==='gate'||kind==='ray')g.fork(channel(g,head,kind));
    else head.run(command(g,head,kind,group));
  }
  for(let i=1;i<count;i++){
    const rank=Math.floor((i-1)/2), side=i%2?-dir:dir;
    // 两翼交错压入，给玩家留出回中时间。日轮逐架排开，终鼓全队同拍。
    const pairGap=i===1 ? .35 : i%2 ? .93 : .13;
    const gap=kind==='drum' ? .08 : sun ? .47 : pairGap;
    yield* g.wait(gap);
    const lane=sun ? 450+dir*(300-600*(i-1)/Math.max(1,count-2)) : 450+side*365;
    const n=spawn({...wings[(i-1)%2],ai:undefined},lane);
    if(kind==='drum'){
      n.data.weakWeapon='purple';
      n.data.linkTo=head.id;
    }
    n.run(escort(g,n,kind,side,rank,head));
  }
  yield* g.until(()=>group.every(n=>n.dead||n.vy<0&&n.y<-85),4);
  for(const n of group)if(!n.dead)g.remove(n);
  // 双炮留出中路，天秤邀请横划。切入读线时清掉前一队的余弹，击落领队可收金。
  if(kind==='coil'||kind==='sunrise')g.clearBullets(head.hp<=0);
}

export { chargePillar, LightningPillar, stormSupport, strikePart } from './stage3_storm';
