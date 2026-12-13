// 接应船后的金环和潮头由 river-fleet 按同一组坐标绘制。
import type { Co, G } from '../game/api';
import type { Enemy } from '../game/enemy';
import { ESCORT_TIME, spawnBoat } from './stage2_rescue';

export const TIDE = { offset:155, radius:115, hold:.36 } as const;

export interface Ebb {
  start:number;
  warn:number;
  radius:number;
  angles:number[];
}

// 第一轮反扑过去，玩家已能击破暴露的目标。随后从两侧吐水，给回到中路的战机留一道射界。
export function* tideVolleys(g:G,target:Enemy,fleet:boolean):Co {
  if(!target.parent?.data.tideTurned)yield* g.wait(.65);
  const period=(fleet ? 2.32 : 2.42)/g.difficulty.aggression;
  const warn=.52*g.difficulty.warn;
  const sides=[-1,1].map(d=>({d,x:target.x-d*target.radius*target.scaleX}));
  for(;;){
    for(const {x} of sides)g.fx.charge(x,target.y,26,warn,[.3,1.25,1.45]);
    yield* g.wait(warn);
    for(const {d,x} of sides){
      g.fan(x,target.y,Math.PI/2+d*(fleet ? .47 : .4),
        fleet ? 6 : 3,fleet ? .78 : .5,fleet ? 145 : 118,
        {shape:'rice',color:'cyan',angVel:fleet ? d*.06 : 0});
    }
    yield* g.wait(period-warn);
  }
}

/** 沿用道中脱险时放出的纸鸢。锁已经打掉时，船工不会跨阶段误伤下一个目标。 */
export function sendBoats(g:G,targets:Enemy[],label:string) {
  if(!targets.length)return;
  g.caption('老盾',`${targets.length} 艘灯舟赶到了。船工帮你拆${label}！`,2.7);
  for(const [i,n] of targets.entries()){
    const boat=spawnBoat(g,n.x,1090);
    boat.data.lampBearer=i+1===g.chapterPath.riverLamp;
    boat.alpha=0;
    boat.scaleX=boat.scaleY=.82;
    boat.run((function*():Co {
      if(i)yield* g.wait(i*.19);
      if(n.dead){g.remove(boat);return;}
      boat.data.cue='castOff';boat.data.savedAt=g.t;
      boat.data.savedX=boat.x;boat.data.savedY=boat.y;
      boat.data.escortTarget=n;boat.data.escortStart=g.t;
      g.fork(boat.tween('alpha',1,.28));
      yield* boat.moveTo(n.x,660,ESCORT_TIME);
      if(!n.dead){
        n.data.byBoat=true;
        g.fx.burst(n.x,n.y,16,140,[1.7,1.2,.45]);
        g.damage(n,n.hp,n.x,n.y,true,'ink');
      }
      boat.data.escortTarget=undefined;
      boat.vx=boat.x<450 ? 110 : -110;
      boat.vy=230;
      yield* boat.tween('alpha',0,.65);
      g.remove(boat);
    })());
  }
}

/** 宝塔示范一次，蜃战时亲手救下的船一同回援。接应船自身不计救援数。 */
export function* turnTide(g:G,boat:Enemy,target:Enemy,fleet:boolean):Generator<unknown,boolean,unknown> {
  const count=fleet ? g.rescued : 0;
  const crew=Array.from({length:count},(_,i)=>{
    const x=450+(i-(count-1)/2)*170;
    const n=spawnBoat(g,x,1150);
    n.scaleX=n.scaleY=.76;
    n.alpha=.3;
    n.run(n.tween('alpha',1,.5));
    n.run(n.moveTo(x,1000+Math.abs(x-450)*.21,.68));
    return n;
  });
  g.clearBullets(true);
  const d=boat.data;
  d.cue='tide';d.crew=crew;d.target=target;
  d.mode='incoming';d.progress=0;d.counter=0;
  const seconds=(fleet ? 2.8 : 3.6)*g.difficulty.warn;
  const start=g.t;
  const y=boat.y+TIDE.offset;
  const crest=(height:number)=>{
    d.crest=height;
    g.bg(6,(d.mode==='return'?-1:1)*height/1200);
  };
  g.caption('青璃',count ? `${count} 艘灯舟来助阵了！停进金环，一起把浪推回去！` : '飞进船后的金环，停稳就能把浪推回去！',seconds);
  try {
    while(g.t-start<seconds){
      d.remaining=seconds-(g.t-start);
      const near=g.player.alive && Math.hypot(g.player.x-boat.x,g.player.y-y)<=TIDE.radius;
      d.progress=near ? Math.min(1,d.progress+g.dt/TIDE.hold) : 0;
      crest(462+(boat.y-462)*(g.t-start)/seconds);
      if(d.progress>=1)break;
      yield;
    }
    const success=d.progress>=1;
    d.mode=success ? 'return' : 'miss';
    const begin=g.t;
    const top=d.crest;
    d.remaining=0;
    if(success){
      g.sfx('counter_success');
      g.fx.shockwave(boat.x,boat.y,210,6,.54);
      for(const n of [boat,...crew]) {
        n.tint=[1.6,1.22,.68];
        n.glow=1.8;
        g.fx.burst(n.x,n.y-35,10,105,[1.7,1.15,.33]);
      }
      if(count===4)g.caption('老盾','四船齐推，撞开实珠！',2.4);
      g.drop('ink',g.player.x,g.player.y-70);
    }else{
      g.caption('青璃',fleet ? '避开扇浪，再射实珠！' : '避开扇浪，再射塔心！',2.4);
    }
    if(target.parent)target.parent.data.hudHint=success ? '反潮破阵' : '避开扇浪';
    // 悬停弹一出现就能伤人。退潮时先在水面画出各路弹道，留给玩家横移的时间。
    // 中间始终有一发，难度只影响两侧的密度。
    const duration=success ? .88 : .8*g.difficulty.warn;
    let ebb:Ebb|undefined;
    if(!success){
      const pairs=Math.round(4*g.difficulty.count);
      const radius=target.radius*target.scaleY+18;
      const angles=Array.from({length:pairs*2+1},(_,i)=>Math.PI/2+(i-pairs)*.84/pairs);
      d.ebb=ebb={start:begin,warn:duration,angles,radius};
      g.fx.charge(target.x,target.y,68,duration,[.3,1.25,1.45]);
    }
    while(g.t-begin<duration){
      d.counter=(g.t-begin)/duration;
      crest(top+((success ? target.y : 1200)-top)*d.counter);
      yield;
    }
    if(success){
      g.fx.impulse?.(0,-9);
      g.fx.shockwave(target.x,target.y,350,10,.5);
      g.fx.burst(target.x,target.y,34,205,[1.8,1.3,.5]);
      g.sfx('boss_part');
      g.clearBullets(true);
    }else if(ebb){
      g.sfx('enemy_shot_big');
      const {angles,radius}=ebb;
      for(const a of angles){
        g.shoot(target.x+radius*Math.cos(a),target.y+radius*Math.sin(a),a,128,{color:'cyan',shape:'petal'});
      }
    }
    return success;
  }finally{
    g.bg(6,0);
    d.cue=d.ebb=undefined;
    for(const n of crew){
      n.vy=215;
      n.run((function*():Co {
        yield* n.tween('alpha',0,.65);
        g.remove(n);
      })());
    }
  }
}
