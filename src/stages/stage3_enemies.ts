import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';

export const PI=Math.PI;
export const clamp=(v:number)=>Math.max(80,Math.min(820,v));

export function aim(e:Enemy,g:G):number{
  const old=e.data.oldX??g.player.x;
  const x=old+(g.player.x-old)*(1+g.difficulty.intelligence);
  e.data.oldX=g.player.x;
  return Math.atan2(g.player.y-e.y,clamp(x)-e.x);
}

export function* leave(e:Enemy,g:G):Co{
  yield* g.wait(.7);
  e.vel(-PI/2,180);
}

export function ordinary(name:string,sprite:string,hp:number,ai:(e:Enemy,g:G)=>Co):EnemyDef{
  return {name,sprite,hp,anim:10,score:hp*25,drops:hp>=60?'ink':undefined,ai};
}

// 弧长按实际弹速换算，到达旧机位的距离后沿切线飞离。铜筝双弧合拢，云帆三弧同向。
export function petalArc(e:Enemy,g:G,x:number,y:number,bend:number,wind=false){
  if(y<e.y+260||g.player.y<e.y+240)return;
  const speed=wind?360:390;
  const aim=Math.atan2(y-e.y,x-e.x);
  const span=Math.hypot(x-e.x,y-e.y)*bend/Math.sin(bend)/(speed*g.difficulty.speed);
  for(const j of wind ? [-1,0,1] : [-1,1]){
    const turn=wind ? bend : j*bend;
    g.shoot(e.x,e.y,aim+turn+(wind?j*.21:0),speed,{
      color:wind?'cyan':'magenta',shape:'petal',size:13,angVel:-2*turn/span,
      update:b=>{
        if(b.age>=span){b.angVel=0;b.update=undefined;}
      },
    });
  }
}

// 鼓阵中两翼驻空听令，断鼓便散开。其余编队从航路侧身扫过，云帆在场时借风横掠。
export const Hornet=ordinary('hornet','e_hornet',16,function*(e,g){
  e.data.weakWeapon='red';
  const side=e.x<450 ? -1 : 1;
  const drum:Enemy|undefined=e.data.drum;
  if(drum){
    e.data.linkTo=drum.id;
    yield* e.moveTo(e.x,Math.abs(e.x-450)<180?310:180,.52);
    yield* g.until(()=>drum.dead||drum.sealed>0||!drum.data.cue,3.3);
    e.data.linkTo=undefined;
    e.vel(-PI/2+side*.94,460);
    return;
  }
  const sail:Enemy|undefined=e.data.sail;
  const cross=e.data.formation==='pincer';
  yield* e.moveTo(e.x,195,.54);
  if(g.player.y>e.y+240){
    const a=e.data.formation==='vanguard' ? PI/2 : aim(e,g);
    g.shoot(e.x,e.y,a,340,{color:'cyan',shape:'rice',size:10});
  }
  if(sail && !sail.dead && !sail.sealed){
    const dir=sail.data.windSide;
    yield* e.moveBy(dir*195,155,.65);
    e.vel(-PI/2+dir*.76,440);
    return;
  }
  const turn=side*(cross ? .78 : -.43);
  e.vel(PI/2,265);
  yield* e.tween('angle',turn,.34);
  e.vel(PI/2+turn,360);
});

export const Kite=ordinary('kite','e_kite',70,function*(e,g){
  e.data.weakWeapon='purple';
  e.data.cue='lockOn';
  const dir=g.player.x<450?1:-1;
  yield* e.moveTo(450+dir*200,215,.52);
  for(let k=0;k<3;k++){
    const {x,y}=g.player;
    g.fx.charge(e.x,e.y,42,.4,[1,.35,1]);
    yield* g.wait(.4);
    petalArc(e,g,x,y,k===1 ? .32 : .52);
    if(k<2)yield* e.moveTo(450+dir*(k?125:-170),255+k*50,.85,'inOutQuad');
  }
  e.data.cue=undefined;
  e.vel(-PI/2,370);
});

// 鼓心先点名，翼弹沿同一拍的旧位置交叉。第二拍盯住换位后的落点。
export function* drumBeat(e:Enemy,g:G,group:Enemy[],delay:number,echo?:number):Co{
  const {x,y}=g.player;
  g.fx.charge(e.x,e.y,48,delay,[1,.65,.2]);
  yield* g.wait(delay);
  g.sfx('enemy_shot_big');
  g.fx.shockwave(e.x,e.y,185,4,.32);
  for(const n of group){
    if(n.dead||n.sealed||n.y<65||y<n.y+220||g.player.y<n.y+220)continue;
    // 终鼓第二拍由鼓心封住回头路，僚机另瞄新落点。
    const target=n===e ? echo??x : x;
    const a=Math.atan2(y-n.y,target-n.x);
    // 鼓星的白芯仍是原来的 12，五角旋转不能扩大危险区。
    g.shoot(n.x,n.y,a,390,n===e ? {color:'amber',shape:'star',size:12/.7,counter:{kind:'drum'}}
      : {color:'cyan',shape:'crystal',size:11});
  }
}

export const Drum=ordinary('drum','e_drum',65,function*(e,g){
  e.data.weakWeapon='purple';
  e.data.weakLabel='断鼓停齐射';
  e.data.cue='lockOn';
  yield* e.moveTo(e.x,200,.5);
  for(let k=0;k<2;k++){
    const wings=g.liveEnemies().filter(n=>n.data.drum===e);
    yield* drumBeat(e,g,[e,...wings],.67*g.difficulty.warn);
    if(!k)yield* g.wait(.64);
  }
  e.data.cue=undefined;
  e.vel(-PI/2,350);
});

export const Lancer=ordinary('lancer','e_lancer',20,function*(e,g){
  e.data.weakWeapon='red';
  yield* e.moveTo(e.x,190,e.data.formation==='scales' ? 1 : .62);
  const a=aim(e,g);
  // 机头先转向，后撤蓄力。冲刺只沿锁定时的直线，不在最后一帧追踪。
  yield* e.tween('angle',a-PI/2,.26);
  g.fx.charge(e.x,e.y,24,.75,[.2,1,1]);
  yield* e.moveBy(-Math.cos(a)*32,-Math.sin(a)*32,.75);
  e.vel(a,570);
});

const Gun:EnemyDef={sprite:'s3_node',hp:35,score:300,noCollide:true};
export const Wingfort=ordinary('wingfort','e_wingfort',200,function*(e,g){
  yield* e.moveTo(e.x,210,.65);
  const guns=[-65,65].map(x=>g.attach(e,Gun,[x,65]));
  for(const n of guns){
    n.data.weakWeapon='red';n.data.contentRole='part';n.data.linkTo=e.id;
  }
  const warn=1.22; // 双翼依次中弹，正对领队时给后一翼也留出一轮拆炮时间。
  for(let k=0;k<3 && guns.some(n=>!n.dead);k++){
    // 首轮留中路，次轮把双炮间的缺口平移到玩家身侧，最后一轮回中。
    const shift=k===1 ? clamp(g.player.x+(g.player.x<450?65:-65))-450 : 0;
    const angle=Math.atan2(Math.max(460,g.player.y-275),shift);
    for(const n of guns)if(!n.dead&&!n.sealed){
      g.laser(n.x,n.y,angle,{warn,duration:.52,width:12,color:'amber',follow:n});
    }
    yield* g.until(()=>guns.every(n=>n.dead),warn*g.difficulty.warn+.85);
  }
  // 拆掉双炮立即解除压制；不必等空舰把剩余轮次走完。
  if(guns.every(n=>n.dead)){
    g.fx.shockwave(e.x,e.y,170,4,.36);
    e.vel(-PI/2,335);
  }else yield* leave(e,g);
});
