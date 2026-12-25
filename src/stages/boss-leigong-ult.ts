// 雷公的半血大招，每段一个。规矩和平时一样：雷劈铜，鼓在他身边雷就劈他；打过来的东西能一笔拨回去。
// 应对得好，大招早早收场，他露出一大段破绽；硬躲过去也行，只是要躲满全程。
import { score } from './shouts';
import type { Co } from '../game/api';
import { clamp } from '../core/math';
import { PI, TAU, clamp01, mix, slam, smooth, sweep } from './boss-kit';
import { type Arm, HAFT, type Hammer, v3 } from './boss-leigong-body';
import type { Drum } from './boss-leigong-storm';
import { BASE, GOLD, LIGHT, type LeigongBattle, type Web } from './boss-leigong';

/** 这一招里他挨了几下，挨够 need 下就撑不住。 */
export interface Ult { hits:number; need:number; flinchAt:number }

export function *ultimate(b:LeigongBattle):Co {
  const {w,giant:g,phase}=b, u:Ult=b.ult={hits:0,need:[0,3,2,5,3][phase],flinchAt:-9}, gloom=b.wantGloom;
  w.player.ink=Math.max(w.player.ink,.6);
  b.wantGloom=[0,.5,.35,.55,1][phase];
  w.journal.event('大招 · '+['','追雷','双锤','踢鼓','雷幕'][phase]);
  yield* phase===1 ? chase(b,u) : phase===2 ? twin(b,u) : phase===3 ? volley(b,u) : curtain(b,u);
  b.ult=undefined; b.pool=0; b.web=undefined; b.shade=undefined; b.storm.clear();
  b.wantGloom=gloom; g.rage=0; g.wantPart=0;
  for(const d of b.drums.list) d.mute=false;
  if(u.hits>=u.need) {
    // 撑不住了，整个人往后仰倒，胸口敞着。
    w.clearBullets(true);
    w.sfx('boss:cry_leigong',{vol:.8,pan:b.pan(g.x)}); w.sfx('counter_success');
    b.stunUntil=w.t+2.3;
    yield* b.reel(2.3);
  } else {
    // 放完也累，垂着手喘两口。
    b.openUntil=w.t+1.5;
    yield* b.hold(1.3,(k,t)=>{
      g.want.pitch=.4*(1-k)+.1*Math.sin(t*7.5)*(1-k); g.want.lean=0; g.want.yaw=0; g.want.y=BASE;
      for(const a of g.arms) { a.goal=g.at(a.side*250,mix(140,40,smooth(k)),80); a.point=v3(a.side*.75,mix(.5,-.7,smooth(k)),.1); a.rate=5; a.busy=true; }
    });
  }
}

/** 挨了一下的踉跄，1 是刚挨上。每招都在自己的动作上叠一层。 */
function flinch(b:LeigongBattle,u:Ult) {
  const g=b.giant, k=1-smooth((b.w.t-u.flinchAt)/.75);
  if(k<=0) return 0;
  g.want.pitch=mix(g.want.pitch,-.65,k); g.want.lean+=(g.x<450?1:-1)*.2*k;
  for(const a of g.arms) if(a.hammer.mode!=='stuck') { const p=g.at(a.side*(290+30*k),20-60*k,120); a.goal={x:mix(a.goal.x,p.x,k),y:mix(a.goal.y,p.y,k),z:mix(a.goal.z,p.z,k)}; }
  return k;
}

// ------------------------------------------------------------ 一、追雷

/** 「来」字出口后隔这么久雷落地，刚好是嗓门最亮的那一下。 */
const BLAST=.05;

/** 大喊一声「雷！」，山川震动，电往云里聚；再喊「来！」，第一道雷应声劈下。然后擂胸鼓，擂一下，云里就落一记雷，追着玩家落；人在铜鼓边上，雷就改去劈鼓。擂得越来越急。 */
function *chase(b:LeigongBattle,u:Ult):Co {
  const {w,giant:g,storm,beat}=b;
  // 雷在「来」字喊响的那一下落地，也正踩在鼓点上。预兆的时长和后面的雷一样，难度低、预兆长时喊得晚一点。
  const {beats,accent}=score('lei-chase'), warn=1.05*b.warn, need=Math.max(accent+BLAST,warn);
  let blast=b.onBeat(need);
  if(blast<need) blast+=beat;
  const shout=blast-BLAST-accent, hush=shout+beats[0].end;
  b.hail('lei-chase',blast-BLAST);
  let shaken=false, charged=false, sent=false;
  yield* b.hold(blast,(_k,t)=>{
    // 先吸一口气，喊出口就猛一仰头、两臂举开。
    const up=smooth((t-shout)/.16), breath=smooth(t/.2)*(1-up), swing=smooth((t-blast+.13)/.13), p=w.player;
    g.walk=0; g.rage=1.2*up; g.want.x=mix(g.want.x,450,.05); g.want.y=BASE-14*up+8*breath; g.want.pitch=.18*breath-.75*up+.9*swing; g.want.lean=.02*Math.sin(t*26)*up; g.want.yaw=0;
    for(const a of g.arms) { a.goal=g.at(a.side*mix(mix(215,300,up),70,swing),mix(mix(10,-130,up),14,swing),190); a.point=v3(a.side*.7,-.7,.3); a.rate=swing>0 ? 40 : 16; a.busy=true; a.hammer.heat=Math.max(a.hammer.heat,b.pool); }
    if(!shaken && t>=shout) { shaken=true; b.rumble(1); }
    if(!charged && t>=hush) { charged=true; w.sfx('boss:thunder_charge',{vol:1,pan:b.pan(g.x),lead:blast-t}); }
    b.pool=clamp01((t-hush)/(blast-hush));
    if(charged) for(const d of b.drums.list) d.heat=Math.max(d.heat,1.3*b.pool);
    if(!sent && t>=blast-warn) { sent=true; storm.drops.push({x:mix(p.x,450,.15),y:p.y,at:w.t,warn,node:{x:p.x,y:p.y},done:false,seed:w.rng.next()*99,kind:'chase',first:true}); }
  });
  b.pool=0;
  const start=w.t;
  for(let n=0;w.t-start<10.6 && u.hits<u.need;n++) {
    const p=w.player, a=g.arms[n%2], o=g.arms[1-n%2], late=n>=5, gap=beat*(late ? 1.5 : 2);
    g.heat=1.3; g.rage=1.2;
    w.sfx('boss:drum',{vol:.85,pan:b.pan(g.x)});
    w.fx.impulse(0,7); w.fx.shockwave(g.x,g.y,230,8,.4); b.wave(g.x,g.y+130,.5);
    storm.drops.push({x:mix(p.x,450,.15),y:p.y,at:w.t,warn:(late ? .92 : 1.05)*b.warn,node:{x:p.x,y:p.y},done:false,seed:w.rng.next()*99,kind:'chase'});
    if(n%3===2) b.pluck(n%5,3);
    b.handy=b.drums.list.slice().sort((c,d)=>Math.hypot(c.x-g.x,c.y-g.y)-Math.hypot(d.x-g.x,d.y-g.y))[0];
    yield* b.hold(gap,(_k,t)=>{
      const hit=1-smooth((t-.08)/.4), lift=smooth((t-gap+.4)/.4);
      g.walk=.25; g.want.x=450; g.want.y=BASE+18*hit;
      a.goal=g.at(a.side*mix(225,64,hit),mix(-30,14,hit),200); a.point=v3(a.side*.75,-.65,.3); a.rate=26; a.busy=true;
      o.goal=g.at(o.side*(225+45*lift),-20-80*lift,190); o.point=v3(o.side*.75,-.65,.3); o.rate=10; o.busy=true;
      g.want.pitch=.45*hit-.25*lift; g.want.lean=a.side*.09*hit-o.side*.05*lift; g.want.yaw=a.side*.12*hit;
      flinch(b,u);
      return u.hits>=u.need;
    });
    // 挨了雷，拍子断掉，缓过来才接着擂。
    if(w.t-u.flinchAt<.7) { storm.drops=[]; yield* b.hold(1.25,()=>{ g.want.y=BASE; flinch(b,u); }); }
  }
}

// ------------------------------------------------------------ 二、双锤

interface Orbit { arm:Arm; m:Hammer; from:{x:number;y:number}; angle:number; was:{x:number;y:number}[]; struck:Map<Drum,number>; whirl:number; shed:number; down:boolean }

/** 两把锤抡圆了一起扔，绕场交叉两圈再回手。飞回来的锤没劲了，撞到鼓就栽进云里。没锤的手一拳一拳砸云追人，两把都没了就再加上扔鼓。 */
function *twin(b:LeigongBattle,u:Ult):Co {
  const {w,giant:g,drums}=b, armed=g.arms.filter(a=>a.hammer.mode==='held'), bare=g.arms.filter(a=>a.hammer.mode==='broken');
  if(armed.length) u.need=armed.length;
  // 「下」字喊出来，锤就甩出去。空手的时候先抡拳，对准第一拳砸到云上。
  const wind=b.onBeat(1.5*b.warn);
  b.hail('lei-hammer',armed.length ? wind : wind+PUNCH*Fist.FALL);
  w.sfx('boss:inhale',{vol:.9,pan:b.pan(g.x),lead:wind});
  let whoosh=0;
  yield* b.hold(wind,(k,t)=>{
    // 越抡越快。
    const up=smooth(k*2.4), a0=TAU*(.6*t+1.5*t*t/wind), out=smooth((t-wind+.2)/.2);
    g.walk=0; g.rage=1.2*up; g.want.x=mix(g.want.x,450,.06); g.want.y=BASE-12*up+44*out; g.want.pitch=-.4*up+1*out; g.want.lean=.07*Math.sin(a0)*up; g.want.yaw=.16*Math.cos(a0)*up;
    for(const a of armed) {
      a.goal=g.at(a.side*(292-60*out),-30*up+110*out+18*Math.sin(a0),170); a.rate=out>0 ? 30 : 10; a.busy=true;
      a.point=v3(a.side*Math.cos(a0)*.95,Math.sin(a0)*.95,.3); a.hammer.heat=Math.max(a.hammer.heat,1.1*k);
    }
    for(const a of bare) { a.goal=g.at(a.side*(255+20*up),-70*up,200); a.rate=8; a.busy=true; }
    if(t>whoosh) { whoosh=t+mix(.42,.16,k); w.sfx('boss:heavy_swing',{vol:.35+.35*k,pan:b.pan(g.x)}); }
  });
  if(!armed.length) { yield* fists(b,u); return; }
  w.sfx('rush',{vol:1});
  const lap=2.75, laps=lap*2, home=1.5, total=laps+home;
  const orbits:Orbit[]=armed.map(arm=>({arm,m:arm.hammer,from:{x:arm.hammer.grip.x,y:arm.hammer.grip.y},angle:Math.atan2(arm.hammer.axis.y,arm.hammer.axis.x),
    was:[{...arm.hammer.grip},{...arm.hammer.head}],struck:new Map(),whirl:0,shed:0,down:false}));
  for(const o of orbits) { o.m.mode='fly'; o.m.roll=0; }
  const knuckles=bare.map(arm=>new Fist(arm,.5)), eye={x:450}, last=orbits.map(()=>({x:0,y:0}));
  let met=0, landed=-1;
  yield* b.hold(total+3.6,(_k,t)=>{
    const p=w.player, back=smooth((t-laps)/home);
    // 两圈之间的空当跟着人慢慢挪，锤圈里面和场角都站得住。
    eye.x+=clamp(clamp(p.x,365,535)-eye.x,-70*w.dt,70*w.dt);
    let cx=0;
    for(const [i,o] of orbits.entries()) {
      const {m,arm}=o, s=arm.side;
      if(m.mode==='fly') {
        const q=(s<0 ? PI : 0)+s*TAU*Math.min(t,laps)/lap, ox=eye.x+322*Math.cos(q), oy=800+262*Math.sin(q);
        const out=smooth(t/.55), end=g.at(s*262,34);
        // 从手里甩出去，绕完圈再划回手里。
        const u1=back, wide=Math.sin(PI*u1);
        const x=mix(mix(o.from.x,ox,out),end.x,u1)+s*60*wide, y=mix(mix(o.from.y,oy,out),end.y,u1)+190*wide;
        o.angle+=s*mix(12.5,6.5,back)*w.dt;
        m.axis={x:Math.cos(o.angle),y:Math.sin(o.angle),z:.05};
        m.grip.x=x-m.axis.x*HAFT*.68; m.grip.y=y-m.axis.y*HAFT*.68; m.grip.z=170+(s>0 ? 26 : 0); m.heat=mix(1,.25,back);
        const h=m.head, now=[{x:m.grip.x,y:m.grip.y},{x:h.x,y:h.y}];
        sweep(w,m.part,o.was,now,28); o.was=now;
        last[i]={x,y};
        if((o.whirl-=w.dt)<=0) { o.whirl=.27; w.sfx('boss:heavy_swing',{vol:.36,pan:b.pan(x)}); }
        if((o.shed-=w.dt*w.difficulty.count)<=0 && t>.4 && !back) { o.shed=.2; if(Math.hypot(p.x-h.x,p.y-h.y)>150) drums.shot(h.x,h.y,Math.atan2(y-800,x-eye.x),110,GOLD); }
        for(const d of drums.list) {
          if(d.held || Math.min(Math.hypot(d.x-h.x,d.y-h.y),Math.hypot(d.x-x,d.y-y))>112) continue;
          const thrown=w.t-d.pushedAt<1 && d.speed>210;
          if(back>.05 || thrown) {
            // 劲用完了，或者鼓迎着撞上来，锤就被磕下去。
            const l=Math.hypot(h.x-d.x,h.y-d.y)||1;
            d.kick((d.x-x)/l*200,(d.y-y)/l*200+60,w.t);
            slam(w,d.x,d.y,.6,{sound:'boss:bronze'}); w.sfx('counter_success'); w.journal.event('鼓挡飞锤');
            m.axis={x:(h.x-d.x)/l*.3,y:.86,z:-.3};
            m.grip.x=clamp(h.x+(h.x-d.x)/l*70,140,760)-m.axis.x*HAFT; m.grip.y=clamp(h.y+30,560,880)-m.axis.y*HAFT; m.grip.z=130;
            b.bury(m,3);
            break;
          }
          if(t-(o.struck.get(d)??-9)<.9) continue;
          o.struck.set(d,t);
          const l=Math.hypot(d.x-x,d.y-y)||1;
          d.kick((d.x-x)/l*380,(d.y-y)/l*380,w.t);
          drums.ring(d,12,140,0,0,LIGHT);
          slam(w,d.x,d.y,.35,{sound:'boss:bronze'});
        }
      }
      if(m.mode==='stuck' && !o.down) { o.down=true; u.hits++; u.flinchAt=w.t; }
      cx+=m.head.x/orbits.length;
      arm.goal=g.at(s*(235+30*Math.sin(t*5)),50-40*back,120); arm.rate=6; arm.busy=true;
    }
    // 两锤交错，擦出一把火星。
    if(orbits.length===2 && orbits.every(o=>o.m.mode==='fly') && t>.6 && !back && t>met && Math.hypot(last[0].x-last[1].x,last[0].y-last[1].y)<70) {
      met=t+.8;
      const x=(last[0].x+last[1].x)/2, y=(last[0].y+last[1].y)/2;
      w.sfx('boss:bronze',{vol:.9,pan:b.pan(x)}); w.fx.burst(x,y,34,420,[2.2,1.4,.5],.5); w.fx.shockwave(x,y,190,8,.35); w.fx.shake(.16);
      for(let i=0;i<10;i++) drums.shot(x,y,i/10*TAU+.3,150,GOLD);
    }
    g.walk=0; g.rage=.7; g.want.x=450; g.want.y=BASE; g.want.lean=clamp((cx-450)*.0005,-.16,.16); g.want.yaw=clamp((cx-450)*.0014,-.5,.5); g.want.pitch=.1;
    for(const f of knuckles) f.tick(b,t,1.35);
    flinch(b,u);
    b.handy=drums.list.slice().sort((c,d)=>c.y-d.y)[0];
    if(orbits.some(o=>o.m.mode==='fly')) return t>=total;
    // 锤都栽了，他先抡空着的拳头再追几下，才顾得上去拔。
    if(landed<0) { landed=t; if(!knuckles.length) knuckles.push(new Fist(g.arms[w.player.x<450 ? 0 : 1],t+.3)); }
    for(const o of orbits) if(o.m.mode==='stuck' && o.m.pool<=0) b.snap(o.arm);
    return t-landed>3.6;
  });
  b.shade=undefined;
  for(const o of orbits) if(o.m.mode==='fly') { o.m.mode='held'; Object.assign(o.arm.hand,o.m.grip); w.sfx('boss:bronze',{vol:.8,pan:b.pan(o.arm.hand.x)}); w.fx.burst(o.arm.hand.x,o.arm.hand.y,14,220,[2,1.3,.5],.4); }
  const stuck=orbits.filter(o=>o.m.mode==='stuck').map(o=>o.arm);
  if(!stuck.length) return;
  // 弯腰去拔锤，这会儿柄和胸口都露着。
  b.openUntil=w.t+3.1;
  yield* b.pull(stuck,3.1);
  for(const a of stuck) if((a.hammer as Hammer).mode==='stuck') b.free(a.hammer);
}

/** 一只追着人砸云的拳头。先举起来跟人，最后半秒认准一处砸下去；砸到鼓，鼓就朝人飞过去。 */
class Fist {
  /** 一拳砸到底占整个来回的几成。 */
  static readonly FALL=.72;
  private n=-1; private x=450; private y=800; private done=false;
  constructor(readonly arm:Arm,private readonly delay:number) {}
  tick(b:LeigongBattle,t:number,period:number) {
    const {w,giant:g}=b, {arm}=this, p=w.player, s=arm.side;
    const q=(t-this.delay)/period, n=Math.floor(q), v=(q-n)*period, fall=period*Fist.FALL;
    if(q<0) return;
    if(n!==this.n) { this.n=n; this.done=false; this.x=clamp(p.x,150,750); this.y=clamp(p.y,560,930); }
    if(v<fall-.42) { const k=1-Math.exp(-w.dt*5); this.x+=(p.x-this.x)*k; this.y+=(clamp(p.y,560,960)-this.y)*k; }
    const lift=smooth(v/.34), k=clamp01((v-fall+.13)/.13), up=g.at(s*240,-90,230);
    arm.goal=v>fall ? {x:this.x,y:this.y-16,z:60} : {x:mix(up.x,this.x,k),y:mix(up.y,this.y-16,k),z:mix(230,60,k)}; arm.rate=k>0 ? 55 : 9; arm.busy=true;
    if(v<fall) b.shade={x:this.x,y:this.y,k:lift*(.4+.6*k)}; else if(b.shade?.x===this.x) b.shade=undefined;
    g.want.y=mix(g.want.y,clamp(this.y-385,BASE,520),k||(v>fall?.8:0)); g.want.x=clamp(this.x-s*150,330,570); g.want.lean=s*(.2*lift*(1-k)-.16*k); g.want.pitch=-.35*lift*(1-k)+.9*k;
    if(v<fall || this.done) return;
    this.done=true;
    b.crush(this.x,this.y,64); b.wave(this.x,this.y,1);
    slam(w,this.x,this.y,.5,{sound:'boss:metal_slam'});
    const d=b.drums.list.find(d=>!d.held && Math.hypot(d.x-this.x,d.y-this.y)<98);
    if(d) punch(b,d,680);
    else for(let i=0;i<12;i++) { const a=(i+.5)/12*TAU; if(Math.hypot(p.x-this.x-Math.cos(a)*60,p.y-this.y-Math.sin(a)*60)>70) b.drums.shot(this.x+Math.cos(a)*50,this.y+Math.sin(a)*50,a,150,LIGHT); }
  }
}

/** 一拳打在鼓上，鼓朝人飞过去。 */
function punch(b:LeigongBattle,d:Drum,v:number) {
  const {w}=b, p=w.player, a=Math.atan2(p.y-d.y,p.x-d.x);
  d.foe=true; d.heat=1.4; d.z=-20; d.struckAt=w.t; d.kick(Math.cos(a)*v,Math.sin(a)*v,w.t); d.freeUntil=w.t+.35; b.handy=d;
  slam(w,d.x,d.y,.55,{dirX:Math.cos(a),dirY:Math.sin(a),sound:'boss:drum'});
  w.sfx('rush',{vol:.7,pan:b.pan(d.x)});
}

/** 空手追着砸，一拳一个来回。 */
const PUNCH=.92;
/** 两把锤都没了：左一拳右一拳追着砸，隔两拳扔一面鼓。 */
function *fists(b:LeigongBattle,u:Ult):Co {
  const {w,giant:g}=b, start=w.t;
  for(let n=0;w.t-start<9 && u.hits<u.need;n++) {
    const arm=g.arms[n%2];
    if(n%3===2) { yield* b.lob(arm); continue; }
    const f=new Fist(arm,0);
    yield* b.hold(PUNCH,(_k,t)=>{ g.walk=0; g.want.yaw=0; f.tick(b,Math.min(t,PUNCH-.01),PUNCH); flinch(b,u); return u.hits>=u.need; });
    b.shade=undefined;
  }
}

// ------------------------------------------------------------ 三、踢鼓

/** 把三面鼓招到跟前，一拳一面连着打过来，后一面带着电连上前一面。拨回去的鼓就哑了，网上少一头。 */
function *volley(b:LeigongBattle,u:Ult):Co {
  const {w,giant:g,drums,beat}=b, SLOT=[[262,640],[638,640],[450,706]] as const;
  const web:Web={links:[],at:w.t,beats:9,lit:-1,count:0,shocked:false,only:new Set()}, loose=web.only!;
  const live=()=>drums.list.filter(d=>!d.mute);
  const over=()=>u.hits>=u.need || live().length===0;
  for(let round=0;round<2 && u.hits<u.need;round++) {
    for(const d of drums.list) d.mute=false;
    // 两臂往怀里一收，鼓顺着云浪聚到他面前。
    const crowd=live(), time=b.onBeat((round ? 1.05 : 1.45)*b.warn);
    // 蓄电声在第一拳打出去时收住。
    w.sfx('boss:thunder_charge',{vol:.9,pan:b.pan(g.x),lead:time+(round ? .62 : .8)*b.warn}); w.sfx('boss:gale',{vol:.7});
    b.web=undefined; loose.clear();
    const slot=new Map(crowd.sort((c,d)=>c.x-d.x).map((d,i)=>[d,SLOT[crowd.length===3 ? [0,2,1][i] : i]]));
    yield* b.hold(time,k=>{
      const in_=smooth(k*1.5);
      g.walk=0; g.wantPart=-.6*in_; g.rage=in_; g.want.x=450; g.want.y=BASE-8*in_; g.want.pitch=-.4*in_; g.want.lean=0; g.want.yaw=0;
      for(const a of g.arms) { a.goal=g.at(a.side*mix(320,190,in_),mix(120,-10,in_),190); a.point=v3(a.side*.7,-.6,.3); a.rate=8; a.busy=true; }
      for(const [d,[x,y]] of slot) {
        const e=1-Math.exp(-w.dt*(2+5*k)); d.vx*=.9; d.vy*=.9; d.foe=false; d.movedAt=w.t;
        d.x+=(x-d.x)*e; d.y+=(y-d.y)*e; d.heat=Math.max(d.heat,.5*k); d.vs+=w.dt*4*k;
      }
      flinch(b,u);
    });
    // 一拳一面。先抡开哪只手，打的就是哪一侧那面。
    const order=[...slot.keys()].sort((c,d)=>slot.get(c)![1]-slot.get(d)![1]);
    if(round) order.reverse();
    for(const [i,d] of order.entries()) {
      if(over()) break;
      const arm=g.arms[d.x<430 ? 0 : d.x>470 ? 1 : i%2], s=arm.side, draw=b.onBeat((round ? .62 : .8)*b.warn);
      let hx=d.x, hy=d.y;
      // 第一拳打在「好」字上
      if(!round && !i) b.hail('lei-kick',draw);
      yield* b.hold(draw,(k,t)=>{
        const back=smooth(k*1.8), out=smooth((t-draw+.12)/.12), at=g.at(s*270,-60,210);
        hx=d.x; hy=d.y;
        g.walk=0; g.wantPart=0; g.want.x=clamp(mix(450,d.x-s*70,back),330,570); g.want.y=BASE+42*out; g.want.pitch=-.45*back*(1-out)+.9*out; g.want.lean=s*(.24*back*(1-out)-.2*out); g.want.yaw=s*(.5*back*(1-out)-.6*out);
        arm.goal={x:mix(at.x,hx,out),y:mix(at.y,hy-70,out),z:mix(210,120,out)}; arm.point=v3(s*(.5-.5*out),-.7+1.5*out,.4); arm.rate=out>0 ? 55 : 10; arm.busy=true;
        arm.hammer.heat=Math.max(arm.hammer.heat,k); d.heat=Math.max(d.heat,.5+.9*k); d.movedAt=w.t;
        flinch(b,u);
      });
      if(d.mute || w.t-u.flinchAt<.2) continue;
      punch(b,d,(round ? 1020 : 940)*(.7+.3*w.difficulty.speed));
      if(w.bulletCount()<90) drums.ring(d,10,125,.3,i*.3,GOLD);
      loose.add(d);
      if(loose.size>1 && !b.web) { b.web=web; web.at=w.t; }
      const rest=beat*(round ? 1 : 1.5);
      yield* b.hold(rest,k=>{ g.want.pitch=.5*(1-k); arm.goal=g.at(s*mix(150,250,k),mix(190,20,k),140); arm.busy=true; flinch(b,u); });
    }
    // 打出去的鼓之间还连着雷，跟着拍子亮几回。
    for(let n=0;n<2 && b.web && live().filter(d=>loose.has(d)).length>1 && !over();n++) {
      web.lit=w.t+beat*1.1; web.count++;
      w.sfx('thunder',{vol:.45}); w.sfx('boss:drum',{vol:.7}); b.light(450,640,.6);
      for(const d of loose) if(!d.mute) { d.heat=1.2; if(w.bulletCount()<100) drums.ring(d,10,130,beat*.6,n*.3,n%2?LIGHT:GOLD); }
      yield* b.hold(beat*2.4,(_k,t)=>{
        const beatIn=1-smooth(t/.35);
        g.walk=.3; g.wantPart=0; g.want.pitch=.45*beatIn-.2; g.rage=1; g.want.x=450; g.want.lean=0; g.want.yaw=0; g.want.y=BASE;
        for(const a of g.arms) { a.goal=g.at(a.side*(268-120*beatIn),-20+30*beatIn,170); a.point=v3(a.side*.6,-.7,.35); a.busy=true; a.hammer.heat=Math.max(a.hammer.heat,.7); }
        b.gather(web); flinch(b,u);
        return over();
      });
    }
    // 拨回去的那面还在天上飞，等它砸到。
    yield* b.hold(.7,()=>{ flinch(b,u); return !drums.list.some(d=>w.t<d.returnUntil); });
  }
  if(drums.list.every(d=>d.mute)) u.hits=u.need;
}

// ------------------------------------------------------------ 四、雷幕

/** 天上的云整片亮起来，雷一排排从一边扫到另一边。鼓在哪，那一带的雷就全劈到鼓上，鼓边空出一道缺口。 */
function *curtain(b:LeigongBattle,u:Ult):Co {
  const {w,giant:g,storm,drums}=b, STEP=62;
  w.sfx('boss:cry_leigong',{vol:.95});
  for(let n=0;n<3 && u.hits<u.need;n++) {
    // 哪边的手举起来，那边的云先亮，雷就从那边过来。第三回两边一起往中间收。
    const both=n===2, s=n%2 ? 1 : -1, warn=.95*b.warn, wind=b.onBeat((n ? 1.05 : 1.6)*b.warn);
    w.player.ink=Math.max(w.player.ink,.4);
    let blink=0;
    if(!n) w.sfx('boss:thunder_charge',{vol:.8,lead:wind+warn});
    // 「听令」的令字一落，第一排雷就到
    if(!n) b.hail('lei-rain',wind+warn);
    yield* b.hold(wind,(k,t)=>{
      const up=smooth(k*1.8);
      g.walk=0; g.rage=1.4*up; g.heat=Math.max(g.heat,.5*up); g.want.x=both ? 450 : 450+s*70*up; g.want.y=BASE-8*up; g.want.pitch=-.45*up; g.want.lean=both ? 0 : s*.22*up; g.want.yaw=both ? 0 : s*.6*up;
      for(const a of g.arms) { const on=both || a.side===s; a.goal=g.at(a.side*(on ? 285 : 215),on ? 34-120*up : 60,170); a.point=v3(a.side*(on ? .55 : .7),on ? -.85 : -.5,.4); a.rate=8; a.busy=true; if(on) a.hammer.heat=Math.max(a.hammer.heat,1.3*k); }
      if(t>blink) { blink=t+.24; for(const e of both ? [-1,1] : [s]) { b.light(450+e*430,120,.5+.4*k); w.sfx('thunder',{vol:.14+.12*k,pan:e*.7}); } }
      flinch(b,u);
    });
    const cols=both ? 7 : 14, gap=both ? .27 : .185, hits=u.hits;
    let sent=0;
    yield* b.hold(cols*gap+warn+.15,(_k,t)=>{
      while(sent<cols && t>=sent*gap) {
        for(const e of both ? [-1,1] : [s]) {
          const x=450+e*(405-sent*STEP);
          for(let r=0;r<8;r++) storm.drops.push({x:x+(w.rng.next()-.5)*16,y:500+r*92+(sent%2)*46+(w.rng.next()-.5)*22,at:w.t,warn,node:{x,y:0},done:false,seed:w.rng.next()*99,kind:'wall'});
        }
        sent++;
      }
      // 手跟着雷幕一起扫过去。
      const f=clamp((t-warn)/(cols*gap),0,1), at=both ? 1-f : 1-2*f, on=smooth(t/.4);
      if(t>warn && Math.floor((t-warn)/gap)!==Math.floor((t-warn-w.dt)/gap) && f<1) for(const e of both ? [-1,1] : [s]) { const x=450+e*405*(both ? 1-f : 1-2*f); w.sfx('thunder',{vol:.42,pan:b.pan(x)}); b.light(x,700,.55); w.fx.shake(.09); }
      g.walk=0; g.rage=1.2; g.want.x=both ? 450 : 450+s*70*at; g.want.y=BASE; g.want.lean=both ? 0 : s*.2*at; g.want.yaw=both ? 0 : s*.7*at; g.want.pitch=-.2+.3*on;
      for(const a of g.arms) {
        const lead=both || a.side===s;
        a.goal=lead ? g.at(a.side*mix(both ? 170 : -60,285,both ? 1-f : (1+at)/2),mix(-86,30,on),180) : g.at(a.side*230,50,110);
        a.point=v3(a.side*(lead ? .6*at : .6),lead ? .1 : -.7,.5); a.rate=9; a.busy=true; if(lead) a.hammer.heat=Math.max(a.hammer.heat,1.2);
      }
      b.handy=drums.list.slice().sort((c,d)=>Math.hypot(c.x-w.player.x,c.y-w.player.y)-Math.hypot(d.x-w.player.x,d.y-w.player.y))[0];
      flinch(b,u);
      return u.hits>hits;
    });
    // 雷劈回他身上，这一幕就断了。
    if(u.hits>hits) { storm.drops=[]; yield* b.hold(.8,()=>{ flinch(b,u); }); }
    else {
      b.pluck(1,3); b.pluck(3,3);
      // 吸饱了雷的鼓吐出一圈弹，被震得漂开，下一道缺口换了地方。
      for(const d of drums.list) if(w.t-d.struckAt<3.5) { drums.ring(d,12,130,.05,w.rng.next(),LIGHT); d.kick((w.rng.next()-.5)*420,(w.rng.next()-.35)*240,w.t); }
    }
  }
}
