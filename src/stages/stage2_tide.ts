// 接应船后的金环和潮头由 river-fleet 按同一组坐标绘制。
import type { Co, G } from '../game/api';
import type { Enemy } from '../game/enemy';
import type { Bullet } from '../game/bullets';
import { impact, wind } from './stage2_motion';
import { ESCORT_TIME, spawnBoat } from './stage2_rescue';

export const TIDE = { offset:155, radius:115, hold:.36 } as const;

// 绳结和船篷只是水路的标记。机心在下游任一高度横移即可，避免要求触屏玩家来回对准小点。
export const LANDING = { stern:750, half:117, bow:622, start:68, end:213, y:873 } as const;
export interface Landing {
  boat: Enemy;
  side: number;
  sameBank: boolean;
  guarding: boolean;
  hitAt?: number;
  hitX?: number;
  hitY?: number;
  hooked: boolean;
  pull: number;
  rammedAt?: number;
}

function tow(g:G, path:Landing) {
  const p=g.player, x=(p.x-450)*path.side;
  if(!p.alive || p.y<LANDING.stern || x < -LANDING.start) path.hooked=false;
  else if(Math.abs(x)<=LANDING.start) path.hooked=true;
  path.pull=path.hooked ? Math.min(1,Math.max(0,x/LANDING.end)) : 0;
  if(path.pull===1)path.rammedAt=g.t;
}

// 船篷连着两侧水帘。机心贴边也要挡住擦过机体的弹，刚进入绿带时一并拦下带内余弹。
function intercept(g:G,path:Landing,b:Bullet) {
  if(!path.guarding || b.y+b.radius<LANDING.bow)return;
  const dx=b.x-path.boat.x;
  if(Math.abs(dx)>LANDING.half+b.radius+4)return;
  if(g.t-(path.hitAt??-1)>.3)g.sfx('plank',{vol:.58});
  path.hitAt=g.t;
  path.hitX=path.boat.x+Math.sign(dx)*Math.min(Math.abs(dx),LANDING.half);
  path.hitY=Math.max(b.y,LANDING.bow);
  g.fx.burst(path.hitX,path.hitY,8,75,[.4,1.5,1.2]);
  return false;
}

export function* escortPearl(g:G,body:Enemy,jewel:Enemy,boat:Enemy):Co {
  const side=body.data.dock;
  const path:Landing={boat,side,sameBank:side===body.data.shellExit,guarding:false,hooked:false,pull:0};
  body.data.landing=path;
  const update=(b:Bullet)=>intercept(g,path,b);
  let fireAt=g.t+1.38, volley=0, brokenUntil=0;
  try{
    for(;;){
      const p=g.player;
      if(path.sameBank){
        path.guarding=p.alive && p.y>=LANDING.stern && Math.abs(p.x-boat.x)<=LANDING.half;
        body.data.hudHint=path.guarding ? '船篷挡弹，射击实珠' : '飞到灯舟后方挡弹';
      }else if(!path.rammedAt){
        tow(g,path);
        body.data.hudHint=path.hooked ? (side<0?'向左拉绳':'向右拉绳') : '从河心拉向灯舟';
        if(path.rammedAt){
          // 横移已把珠子拉到船舷边。撞击打断当轮蓄力，只有一次，玩家可以继续追射。
          jewel.data.volley=jewel.data.charging=undefined;
          impact(g,body,true);
          brokenUntil=g.t+1.1;
          jewel.data.bloomBroken=true;
          body.data.hudHint='撞碎珠壳，追击实珠';
          g.fork(jewel.tween('offY',278,.19,'inQuad'));
          yield* jewel.tween('offX',side*242,.19,'outQuad');
          g.sfx('boss_part');
          g.fx.shockwave(jewel.x,jewel.y,243,6,.56);
          g.fx.burst(jewel.x,jewel.y+29,21,180,[1.6,1.3,.44]);
          g.fork(jewel.tween('offY',240,.48,'outBack'));
          g.fork(boat.moveBy(0,22,.26,'outQuad'));
          g.clearBullets(true);
          g.journal?.event('牵绳撞珠');
          g.damage(jewel,jewel.maxHp*.23,jewel.x,jewel.y,true,'ink','mechanism');
          yield* g.wait(.94);
          body.data.hudHint='射击实珠';
          fireAt=g.t+1.5;
        }
      }
      // 拉绳与接弹须逐帧响应，圈珠截浪期间仍继续检查船篷和绳索。
      if(jewel.data.volley && jewel.data.volley.sealed!==jewel.data.lastSealedAt){
        jewel.data.volley=jewel.data.charging=undefined;
        impact(g,body,true);
        g.fx.shockwave(jewel.x,jewel.y,167,5,.42);
        g.sfx('counter_success');
        g.journal?.event('圈住实珠截浪');
        brokenUntil=g.t+1.16;
        fireAt=brokenUntil+1.3;
        volley++;
      }
      jewel.data.bloomBroken=g.t<brokenUntil;
      if(jewel.data.bloomBroken)body.data.hudHint='截住了，追打亮心';
      else if(path.rammedAt)body.data.hudHint='射击实珠';
      const aim=volley%2 ? 38 : 111;
      const x=path.rammedAt ? aim : aim+(213-aim)*path.pull;
      if(!jewel.data.bloomBroken || path.hooked && !path.rammedAt)
        jewel.offX+=(side*x-jewel.offX)*Math.min(1,g.dt*8);
      const warn=.65*g.difficulty.warn;
      if(g.t>=fireAt-warn && !jewel.data.volley){
        // 简单保留中缝。普通和困难各有一发正对锁定的旧机位，不能站在河心等整轮弹幕过去。
        const count=g.difficulty.count===1 ? 5 : 4;
        wind(g,body,warn);
        jewel.data.charging=true;
        jewel.data.sealImpactUntil=undefined;
        jewel.data.volley={start:g.t,warn,count,spread:.82,angle:g.aim(jewel.x,jewel.y),sealed:jewel.data.lastSealedAt};
      }
      if(g.t>=fireAt){
        const {angle,count,spread}=jewel.data.volley;
        jewel.data.volley=jewel.data.charging=undefined;
        impact(g,body);
        g.sfx('boss:pearl',{pan:(jewel.x-450)/530});
        g.fan(450-side*215,410,Math.PI/2-side*.1,7,1.12,156,{shape:'rice',color:'violet',update});
        g.fan(jewel.x,jewel.y,angle,count,spread,168,{shape:'petal',color:'cyan',update});
        volley++;
        fireAt=g.t+2.48/g.difficulty.aggression;
      }
      yield;
    }
  }finally{
    path.guarding=false;
    body.data.landing=jewel.data.volley=jewel.data.charging=jewel.data.bloomBroken=undefined;
  }
}

export interface Ebb {
  start:number;
  warn:number;
  radius:number;
  angles:number[];
}

// 实珠从两侧蓄力，塔心则在退到岸边后开瓣。两侧吐水都给正下方留一道射界。
export function* tideVolleys(g:G,target:Enemy,fleet:boolean,opening:(warn:number)=>Generator<unknown,boolean,unknown>):Co {
  if(fleet && !target.parent?.data.tideTurned)yield* g.wait(.65);
  const period=(fleet ? 2.32 : 2.42)/g.difficulty.aggression;
  const warn=.98*g.difficulty.warn;
  for(let k=0;;k++){
    if(fleet){
      // 蜃从选好的岸边向河心折返，开瓣后留在原位等玩家迎击。
      const side=target.parent!.data.dock*(k%2 ? -1 : 1);
      g.fork(target.tween('offY',k%2 ? 184 : 275,.64));
      yield* target.tween('offX',side*127,.64);
    }
    const stopped=yield* opening(warn);
    target.data.charging=false;
    if(!stopped){
      impact(g,target.parent!);
      g.sfx('boss:surf',{pan:(target.x-450)/540});
      for(const d of [-1,1]){
        const x=target.x-d*target.radius*target.scaleX;
        g.fan(x,target.y,Math.PI/2+d*(fleet ? .47 : .4),
          fleet ? 6 : 3,fleet ? .78 : .5,fleet ? 145 : 118,
          {shape:'rice',color:'cyan',angVel:fleet ? d*.06 : 0});
      }
    }
    yield* g.wait(stopped ? .64 : period-warn);
  }
}

/** 沿用道中脱险时放出的纸鸢。锁已经打掉时，船工不会跨阶段误伤下一个目标。 */
export function sendBoats(g:G,targets:Enemy[],label:string,first=1) {
  if(!targets.length)return;
  g.caption('老盾',`${targets.length} 艘灯舟赶到了。船工帮你拆${label}！`,2.7);
  for(const [i,n] of targets.entries()){
    const boat=spawnBoat(g,n.x,1090);
    boat.data.lampBearer=i+first===g.chapterPath.riverLamp;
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
        g.damage(n,n.hp,n.x,n.y,true,'ink','mechanism');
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
  const guardian=target.parent!;
  guardian.data.tide=d;
  const seconds=(fleet ? 2.8 : 3.6)*g.difficulty.warn;
  const start=g.t;
  wind(g,guardian,seconds);
  const y=boat.y+TIDE.offset;
  const crest=(height:number)=>{
    d.crest=height;
    g.bg(6,(d.mode==='return'?-1:1)*height/1200);
  };
  g.caption('青璃',count ? `${count} 艘灯舟来助阵了！停进金环，一起把浪推回去！` : '飞进船后的金环，停稳就能把浪推回去！',seconds);
  try {
    let steady=false;
    while(g.t-start<seconds){
      d.remaining=seconds-(g.t-start);
      const near=g.player.alive && Math.hypot(g.player.x-boat.x,g.player.y-y)<=TIDE.radius;
      d.progress=near ? Math.min(1,d.progress+g.dt/TIDE.hold) : 0;
      if(near && !steady) {
        steady=true;
        g.sfx('lamp',{pan:(boat.x-450)/520,vol:1.25});
      }
      crest(462+(boat.y-462)*(g.t-start)/seconds);
      if(d.progress>=1)break;
      yield;
    }
    const success=d.progress>=1;
    g.journal?.event(success ? count ? count+' 船回援 · 金环反潮' : '金环反潮' : '错过金环 · 退潮');
    d.mode=success ? 'return' : 'miss';
    const begin=g.t;
    const top=d.crest;
    d.remaining=0;
    if(success){
      g.sfx('counter_success');
      g.sfx('boss:surf',{pan:(boat.x-450)/630,vol:.77});
      g.fx.shockwave(boat.x,boat.y,210,6,.54);
      for(const n of [boat,...crew]) {
        n.tint=[1.6,1.22,.68];
        n.glow=1.8;
        g.fx.burst(n.x,n.y-35,10,105,[1.7,1.15,.33]);
      }
      if(count===4)g.caption('老盾','四船齐推，撞开实珠！',2.4);
      g.drop('ink',g.player.x,g.player.y-70);
    }else{
      g.caption('青璃',fleet ? '避开扇浪，再射实珠！' : '避开中路，往灯舟那边追塔心！',2.4);
    }
    guardian.data.hudHint=success ? '反潮破阵' : '避开扇浪';
    // 悬停弹一出现就能伤人。退潮时先在水面画出各路弹道，留给玩家横移的时间。
    // 中间始终有一发，难度只影响两侧的密度。
    const duration=success ? .88 : .8*g.difficulty.warn;
    let ebb:Ebb|undefined;
    if(!success){
      wind(g,guardian,duration);
      const pairs=Math.round(4*g.difficulty.count);
      const radius=target.radius*target.scaleY+18;
      // 宝塔退向灯舟，船侧一束向岸外让路。预告与实弹共用同一组扇骨。
      const bank=Math.sign(boat.x-target.x);
      const angles=Array.from({length:pairs*2+1},(_,i)=>{
        const d=i-pairs;
        if(!fleet && d*bank<0)return Math.PI/2-bank*(.68+.36*(Math.abs(d)-1)/(pairs-1));
        return Math.PI/2+d*.84/pairs;
      });
      d.ebb=ebb={start:begin,warn:duration,angles,radius};
      g.fx.charge(target.x,target.y,68,duration,[.3,1.25,1.45]);
    }
    while(g.t-begin<duration){
      d.counter=(g.t-begin)/duration;
      crest(top+((success ? target.y : 1200)-top)*d.counter);
      yield;
    }
    impact(g,guardian,success);
    if(success){
      g.fx.impulse?.(0,-9);
      g.fx.shockwave(target.x,target.y,350,10,.5);
      g.fx.burst(target.x,target.y,34,205,[1.8,1.3,.5]);
      g.sfx('boss_part');
      g.clearBullets(true);
    }else if(ebb){
      g.sfx('boss:surf');
      const {angles,radius}=ebb;
      for(const a of angles){
        g.shoot(target.x+radius*Math.cos(a),target.y+radius*Math.sin(a),a,fleet ? 128 : 205,{color:'cyan',shape:'petal'});
      }
    }
    return success;
  }finally{
    guardian.data.tide=undefined;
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
