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

// 编队先沿各自的航路射击，再分离。夹击队从两翼交叉，护航队在中路两边分开。
export const Hornet=ordinary('hornet','e_hornet',16,function*(e,g){
  e.data.weakWeapon='red';
  const side=e.x<450 ? -1 : 1;
  const cross=e.data.formation==='pincer';
  e.vel(PI/2,220);
  yield* g.wait(.9);
  g.shoot(e.x,e.y,aim(e,g),180,{color:'cyan',shape:'rice'});
  yield* g.wait(.58/g.difficulty.aggression);
  const turn=side*(cross ? .78 : -.43);
  const start=g.t;
  while(g.t-start<.55){
    e.angle=turn*Math.min(1,(g.t-start)/.55);
    e.vel(PI/2+e.angle,265);
    yield;
  }
  e.angle=turn;
  e.vel(PI/2+turn,310);
});

export const Kite=ordinary('kite','e_kite',70,function*(e,g){
  e.data.weakWeapon='purple';
  yield* e.moveTo(e.x,260,1.2);
  for(let k=0;k<3;k++){
    g.ring(e.x,e.y,5,75,{color:'magenta',shape:'petal'});
    yield* e.moveBy(k%2 ? 140 : -140,40,1.8/g.difficulty.aggression);
  }
  yield* leave(e,g);
});

// 鼓手只指挥同一队的僚机。鼓点之前打掉它，就能截断整轮齐射。
export const Drum=ordinary('drum','e_drum',65,function*(e,g){
  e.data.weakWeapon='purple';
  e.data.weakLabel='断鼓停齐射';
  yield* e.moveTo(e.x,220,1.2);
  for(let k=0;k<3;k++){
    g.fx.charge(e.x,e.y,35,.9,[1,.5,1]);
    yield* g.wait(.9);
    const wings=g.liveEnemies().filter(n=>n!==e && n.data.encounter===e.data.encounter && n.y>0 && n.y<600);
    g.sfx('enemy_shot_big');
    g.fx.shockwave(e.x,e.y,145,3,.35);
    for(const n of wings.slice(0,1+Math.round(g.difficulty.intelligence*3))){
      g.shoot(n.x,n.y,aim(n,g),150,{color:'cyan',shape:'rice'});
    }
    g.ring(e.x,e.y,6,100,{color:'magenta',shape:'orb'});
    yield* g.wait(1.4/g.difficulty.aggression);
  }
  yield* leave(e,g);
});

export const Lancer=ordinary('lancer','e_lancer',20,function*(e,g){
  e.data.weakWeapon='red';
  yield* e.moveTo(e.x,190,1);
  const a=aim(e,g);
  // 机头先转向，后撤蓄力。冲刺只沿锁定时的直线，不在最后一帧追踪。
  yield* e.tween('angle',a-PI/2,.26);
  g.fx.charge(e.x,e.y,24,.75,[.2,1,1]);
  yield* e.moveBy(-Math.cos(a)*32,-Math.sin(a)*32,.75);
  e.vel(a,480);
});

const Gun:EnemyDef={sprite:'s3_node',hp:35,score:300,noCollide:true};
export const Wingfort=ordinary('wingfort','e_wingfort',200,function*(e,g){
  yield* e.moveTo(e.x,210,2);
  const guns=[-65,65].map(x=>g.attach(e,Gun,[x,65]));
  for(const n of guns){
    n.data.weakWeapon='red';n.data.contentRole='part';n.data.linkTo=e.id;
  }
  for(let k=0;k<3 && guns.some(n=>!n.dead);k++){
    for(const n of guns)if(!n.dead){
      g.laser(n.x,n.y,PI/2,{warn:1,duration:.5,width:7,color:'amber',follow:n});
    }
    yield* g.until(()=>guns.every(n=>n.dead),2/g.difficulty.aggression);
  }
  // 拆掉双炮立即解除压制；不必等空舰把剩余轮次走完。
  if(guns.every(n=>n.dead)){
    g.fx.shockwave(e.x,e.y,170,4,.36);
    e.vel(-PI/2,335);
  }else yield* leave(e,g);
});
