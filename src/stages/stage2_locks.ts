import { approach, clamp, Ease, lerp, pointInPoly } from '../core/math';
import type { Co, G, PhaseOpts } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { impact, wind } from './stage2_motion';
import { turnTide } from './stage2_tide';

export const lock: EnemyDef={sprite:'s2_lock',hp:90,radius:28,score:600,noCollide:true,explosion:'s'};
export const core: EnemyDef={...lock,sprite:'s2_node'};
export const pearl: EnemyDef={...lock,sprite:'b_mirage_pearl',radius:40};

export function part(g:G,parent:Enemy,at:[number,number]|string,weapon:'red'|'blue'|'purple',label:string,hp:number,def=lock){
  const n=g.attach(parent,{...def,hp},at);
  if(def===lock)n.def.sealBreak=true;
  n.scaleX=n.scaleY=def===lock ? 1.35 : def===core ? 1.22 : 1;
  n.data.contentRole='part';
  n.data.weakWeapon=weapon;
  n.data.weakLabel=label;
  return n;
}

export function mark(body:Enemy,kind:string,parts:Enemy[]){
  body.data.parts=parts;
  body.data.partType=kind;
  body.data.cue='riverBoss';
}

export const finished=(n:Enemy)=>n.dead || n.sealed>0;

type Spray={angle:number;count:number;spread:number};

// 塔心与实珠开瓣的那一拍，圈住亮点可以截浪。错过照常开火，留出追打时机。
export function* bloom(g:G,n:Enemy,time:number,rays?:Spray,cancel?:()=>void):Generator<unknown,boolean,unknown>{
  const previous=n.data.lastSealedAt;
  n.data.sealImpactUntil=undefined;
  wind(g,n.parent!,time);
  if(rays)n.data.volley={start:g.t,warn:time,...rays};
  n.data.charging=true;
  g.fx.charge(n.x,n.y,48,time,[.3,1.25,1.45]);
  try { yield* g.until(()=>n.data.lastSealedAt!==previous,time); }
  finally { n.data.volley=undefined; }
  if(n.hp<=0)return true;
  if(n.data.lastSealedAt===previous)return false;
  cancel?.();
  impact(g,n.parent!,true);
  g.fx.clearCharges();
  g.fx.shockwave(n.x,n.y,142,5,.42);
  g.sfx('counter_success');
  const sign=n.parent!.data, hint=sign.hudHint;
  n.data.charging=false;
  n.data.bloomBroken=true;
  g.journal?.event(n.data.axle ? '截住'+n.data.weakLabel : n.def.sprite===core.sprite ? '圈住塔心截浪' : '圈住实珠截浪');
  sign.hudHint='截住了，追打亮心';
  try { yield* g.wait(n.data.axle ? .88 : 1.16); }
  finally { n.data.bloomBroken=undefined; sign.hudHint=hint; }
  return true;
}

// 与光路、扇浪和双环预警共用开锁时机。暖色锁芯可以单圈截招，暗锁也能射击或逐次磨损。
const lit=(n:Enemy)=>!!(n.data.charging || n.data.volley);
const bright:[number,number,number]=[1.48,1.23,.76];
const dim:[number,number,number]=[.68,.82,.98];

// 锁和珠沿水道露出正面。贴着预警线一侧仍可打满，横移出射界时平滑减伤。
// 与攻击共用阶段作用域，停火补救、下一轮复用塔心和实珠时均恢复原状。
export function* lineUp(g:G,parts:Enemy[],width=94):Co {
  // 开瓣时的每次落笔都能截招。闭瓣或同一次截浪后的重圈，只能磨损甲片。
  for(const n of parts)if(n.phaseLock && !(n.parent!.data.heart===n && n.parent!.data.phase===2)){
    const scale=n.data.axle || n.parent!.data.finalLock===n ? .42 : .65;
    n.data.sealScale=()=>n.data.charging ? scale : .18;
  }
  try{
    for(;;){
      for(const n of parts)if(!n.dead){
        const dx=Math.abs(g.player.x-n.x);
        const aim=clamp(2-dx/width,0,1);
        const open=lit(n) || n.data.bloomBroken;
        if(n.phaseLock){
          const petal=n.data.bloom=approach(n.data.bloom??0,open?1:0,14,g.dt);
          // 收瓣时侧射只擦到珠壳。截浪后正面追打能直接击穿。
          const teaching=n.parent!.data.heart===n && n.parent!.data.phase===2;
          const side=teaching ? .42 : .24;
          const shell=teaching ? .36 : .16;
          const exposed=teaching ? 1.17 : n.data.bloomBroken ? .83 : .58;
          n.data.shotArmor=lerp(side,1,aim)*lerp(shell,exposed,petal);
        }else{
          n.data.shotArmor=lerp(.25,1,aim)*(open ? 1.15 : .46);
          n.tint=open ? bright : dim;
        }
        n.glow=(open ? 2 : 1)+.5*aim;
      }
      yield;
    }
  }finally{
    for(const n of parts){
      if(n.phaseLock)n.data.sealScale=undefined;
      n.data.shotArmor=n.data.charging=n.data.bloom=undefined;
      n.glow=1;
      if(!n.phaseLock)n.tint=[1,1,1];
    }
  }
}

export function lockHint(kind:'chain'|'hinge'|'lock'|'brace',left:number,armed=false) {
  if(armed)return kind==='chain' ? `圈一条亮链或射击 · 剩 ${left} 道` : `圈一把亮锁或射击 · 剩 ${left} 把`;
  if(kind==='chain')return `圈链或射击 · 剩 ${left} 道`;
  if(kind==='brace')return `圈镜架或射击 · 剩 ${left} 座`;
  return `圈锁或射击 · 剩 ${left} 把`;
}

type LockKind='chain'|'hinge'|'lock';

// 轴心从开场就能射击。最后一根锁索松开后甩向刚选的岸，拦下这一拍就能在原位追打。
function* looseAxle(g:G,body:Enemy,n:Enemy,kind:LockKind):Co {
  const sign=body.data;
  const shore=kind==='chain' ? sign.bank : kind==='hinge' ? sign.shellExit : sign.dock;
  const name=n.data.weakLabel;
  sign.bodyPhase='追打'+name;
  sign.hudHint='开瓣圈住'+name+'，或对准射击';
  g.journal?.event(name+'脱锁');
  const down=Math.PI/2;
  let riposte=false;
  for(let k=0;n.hp>0;k++){
    const side=k%2 ? -shore : shore;
    const x=side*(kind==='chain' ? 194 : kind==='hinge' ? 226 : 167);
    const y=kind==='hinge' ? riposte ? 207 : 315 : k%2 ? 182 : 257;
    const shell=sign.shells?.[side<0 ? 0 : 1];
    g.fork(n.tween('offY',y,.84,'outBack'));
    g.fork(n.tween('offRot',n.offRot+side*Math.PI,.84));
    yield* n.tween('offX',x,.84,'inOutSine');
    yield; // 两个挂点都落稳后再取瞄准线
    const angle=g.aim(n.x,n.y);
    const warn=1.1*g.difficulty.warn;
    if(shell)wind(g,shell,warn);
    // 断掉塔轴直光，下一回它分成两道斜光，中间反而能穿过去。
    // 壳轴受挫会改从高处瞄准。名册重现两楼倒影，任一招都可在蓄力中圈停。
    const rays:Spray|undefined=kind==='hinge' ? {angle:riposte ? angle : down+side*.45,count:9,spread:riposte ? .83 : 1.14}
      : kind==='lock' ? {angle,count:5,spread:.78} : undefined;
    const beams=kind==='chain' ? (riposte ? [-.22,.22] : [0]).map(offset=>
      g.laser(n.x,n.y,angle+offset,{follow:n,warn:1.1,duration:.55,width:21,color:'amber'})) : [];
    const echo=kind==='lock' ? {
      x:2*body.x-n.x,y:n.y,angle:g.aim(2*body.x-n.x,n.y),count:5,spread:.78,
    } : undefined;
    const clear=()=>{
      n.data.echo=undefined;
      for(const beam of beams)beam.kill();
      if(shell)impact(g,shell,true);
    };
    n.data.echo=echo;
    let stopped:boolean;
    try { stopped=yield* bloom(g,n,warn,rays,clear); }
    finally { n.data.echo=undefined; }
    n.data.charging=false;
    if(n.hp<=0)return;
    riposte=stopped;
    if(!stopped){
      impact(g,body);
      if(shell)impact(g,shell);
      g.fx.push(n.x,n.y,-side*155,160,145);
      g.sfx(kind==='lock' ? 'boss:pearl' : 'boss:hinge',{pan:(n.x-450)/530});
      if(rays){
        const hinge=kind==='hinge';
        g.fan(n.x,n.y,rays.angle,rays.count,rays.spread,hinge ? 180 : 215,
          {shape:hinge?'petal':'ring',color:hinge?'cyan':'violet',angVel:hinge?side*.08:0});
        if(echo)g.fan(echo.x,echo.y,echo.angle,echo.count,echo.spread,180,{shape:'ring',color:'cyan'});
      }else{
        for(const d of [-1,1])g.fan(n.x,n.y,angle+d*.38,3,.25,166,{shape:'rice',color:'cyan'});
      }
    }
    yield* g.wait(.84/g.difficulty.aggression);
  }
}

// 阶段血量由尚未拆开的机关直接驱动。超时撤掉弹幕，保留最后的拆解机会。
export function* dismantle(g:G,body:Enemy,parts:Enemy[],kind:LockKind,phase:PhaseOpts,
  attack:()=>Co,onBreak:(n:Enemy,index:number,first:boolean)=>void):Co {
  const name={chain:'塔轴',hinge:'壳轴',lock:'名册'}[kind];
  const axle=part(g,body,[0,kind==='chain'?0:-73],'blue',name,362,core);
  axle.data.axle=axle.phaseLock=true;
  body.data.axle=axle;
  const targets=[...parts,axle];
  const total=targets.reduce((sum,n)=>sum+n.maxHp,0);
  const opened=new Set<Enemy>();
  function* monitor(armed:boolean):Co {
    // 同一笔套住几把锁时，各自磨损，不能一圈拆掉整组。停火后仍可直接圈掉剩余锁。
    for(const n of parts)n.data.sealScale=(loops:number[][])=>{
      if(armed){
        if(!lit(n))return .18;
        // 取本帧开始时的锁，避免同一笔先磨断残血锁，后结算的锁又被当成单圈。
        if(parts.some(other=>other!==n && !opened.has(other) &&
          loops.some(loop=>pointInPoly(other.x,other.y,loop))))return .34;
      }
      // 困难档渡口锁有 175 血，仍让一级笔的 160 点圈伤在预警中打断。
      return kind==='hinge' ? 1.1 : 1;
    };
    body.data.hudHint=opened.size<parts.length ? lockHint(kind,parts.length-opened.size,armed) : '射击'+name;
    for(;;){
      // 同一笔打破两侧时，从战机更靠近的一岸下水。
      const fresh=parts.filter(n=>!opened.has(n)&&finished(n));
      if(fresh.length>1)fresh.sort((a,b)=>Math.abs(a.x-g.player.x)-Math.abs(b.x-g.player.x));
      for(const n of fresh){
        if(armed)g.journal?.event((n.data.byBoat ? '灯舟拆开' : '拆开')+n.data.weakLabel);
        onBreak(n,parts.indexOf(n),!opened.size);
        opened.add(n);
        if(!n.dead)g.remove(n);
      }
      if(!axle.dead && axle.hp<=0){
        g.journal?.event('击碎'+name);
        g.fx.shockwave(axle.x,axle.y,196,6,.4);
        g.sfx('boss_part');
        g.remove(axle);
      }
      const remaining=targets.reduce((sum,n)=>sum+(n.dead?0:n.hp),0);
      body.hp=Math.ceil(body.maxHp*remaining/total);
      if(!remaining)return;
      if(fresh.length){
        if(opened.size<parts.length)body.data.hudHint=lockHint(kind,parts.length-opened.size,armed);
        else if(armed)g.fork(looseAxle(g,body,axle,kind));
        else body.data.hudHint='射击'+name;
      }
      yield;
    }
  }
  mark(body,kind,parts);
  body.data.objective=true;
  body.data.combatTargets=targets;
  const broken=yield* g.phase(body,phase,function*(){
    g.fork(attack());
    g.fork(lineUp(g,targets));
    yield* monitor(true);
  });
  if(!broken){
    const finishRecovery = g.journal?.beginRecovery();
    g.caption('青璃','水面静了。对准剩下的锁和'+name+'开火！',2.5);
    if(!axle.dead){
      axle.def.armor=3;
      g.fork(axle.tween('offY',325,.5));
    }
    g.player.ink=Math.max(.7,g.player.ink);
    yield* monitor(false);
    finishRecovery?.();
  }
  body.data.combatTargets=body.data.axle=undefined;
  body.data.objective=false;
  body.data.cue=body.data.hudHint=undefined;
}

export function shield(target:Enemy){
  target.data.decorative=target.invulnerable=true;
  target.data.weakLabel=target.data.weakWeapon=undefined;
  target.glow=1;target.alpha=.55;
}

// 直接命中同一颗塔心或实珠。断缆和射击镜架共用战斗阶段，超时后仍能完成未拆的机关。
export function* expose(g:G,body:Enemy,target:Enemy,phase:PhaseOpts,attack:()=>Co,
  opts:{boat?:Enemy;phantoms?:Enemy[];opening?:Generator<unknown,number,unknown>;final?:boolean}={}):Co {
  const tower=target.def.sprite===core.sprite;
  const opening=opts.opening;
  const aim=tower ? '射击塔心' : opening ? '从灯舟一侧射击实珠' : '射击双波纹里的实珠';
  body.data.objective=true;
  body.data.hudHint=opts.boat ? '停进船后金环' : opening ? '划断紫缆或射镜架' : aim;
  let breach:number|undefined=opening ? undefined : 0;
  if(opening)body.run((function*():Co {breach=yield* opening;})());

  function* life(armed:boolean):Co {
    const finishRecovery = armed ? undefined : g.journal?.beginRecovery();
    if(breach===undefined)yield* g.until(()=>breach!==undefined);
    body.data.hudHint=aim;
    if(target.invulnerable){
      target.data.decorative=target.invulnerable=false;
      target.data.weakLabel=tower ? '塔心' : '实珠 · 双波纹';
      target.data.weakWeapon='blue';
      target.glow=1.65;target.alpha=1;
      if(opening)g.journal?.event(breach ? '划断紫缆' : '拆开镜架');
      if(breach)g.damage(target,target.maxHp*breach,target.x,target.y,true,'ink','mechanism');
      if(target.hp>0){
        mark(body,tower ? 'heart' : 'phantom',tower ? [target] : opts.phantoms??[]);
        if(armed)g.fork(attack());
      }
    }
    const dive=!armed && !tower;
    const {offX,offY}=target, armor=target.def.armor;
    const side=Math.sign(offX) || body.data.dock;
    const start=g.t;
    if(dive){
      // 停火只撤虚珠。实珠留在原侧、落到朱火三束能同时打中的高度。
      for(const ghost of opts.phantoms??[])if(!ghost.dead)g.remove(ghost);
      body.data.hudHint=side<0 ? '移到左侧射击实珠' : '移到右侧射击实珠';
      g.caption('青璃','实珠沉下来了，飞到它下方开火！',2.4);
      target.glow=2.5;
      target.def.armor=3.4;
    }else if(!armed)g.caption('青璃','塔心露出来了，继续射击！',2.4);
    while(target.hp>0){
      // 错过跟船后仍可停火补射。退潮的塔心归中，不要求初级主炮带追踪矢。
      if(!armed && tower && opts.boat)target.offX=lerp(offX,0,Ease.outCubic(Math.min(1,(g.t-start)/.52)));
      if(dive){
        const k=Ease.outCubic(Math.min(1,(g.t-start)/.52));
        target.offX=lerp(offX,side*116,k);
        target.offY=lerp(offY,405,k);
        target.scaleX=target.scaleY=1+.18*k;
      }
      body.hp=target.hp;
      yield;
    }
    body.hp=0;
    finishRecovery?.();
    shield(target);
    body.data.cue=undefined;
    if(dive){
      // 后续阶段复用同一颗珠，恢复挂点和正常伤害倍率。
      target.def.armor=armor;
      g.fork(target.tween('scaleX',1,.32));
      g.fork(target.tween('scaleY',1,.32));
      g.fork(target.tween('offY',offY,.32));
      yield* target.tween('offX',0,.36);
    }
  }
  const broken=yield* g.phase(body,phase,function*(){
    target.phaseLock=true;
    target.hp=target.maxHp=body.maxHp;
    body.data.combatTargets=[target];
    if(opts.final)body.data.finalLock=target;
    if(opts.boat){
      const turned=yield* turnTide(g,opts.boat,target,!tower);
      body.data.tideTurned=turned;
      body.data.bodyPhase=turned ? '反潮破阵' : tower ? '射击塔心' : '射击实珠';
      if(turned)breach=tower ? 1 : .36+.16*g.rescued;
    }
    yield* life(true);
  });
  if(!broken)yield* life(false);
  body.data.combatTargets=undefined;
  body.data.objective=false;
  body.data.hudHint=undefined;
}
