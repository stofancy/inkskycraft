// 鲲。它是活的，被天城用铁链和铜钉压在云底下。打的是城和钉子，把钉子一颗颗拔出来，它就缓过来一点。
// 四段：破云（跃出、压人、拍尾）、负城（飞过背上躲城炮）、吸海（把碎楼送进它嘴里）、化鹏（拔最后一颗大钉）。
import { chant, shout } from './shouts';
import type { Co } from '../game/api';
import type { EnemyDef } from '../game/enemy';
import { PK } from '../gl/particles';
import { PI, TAU, clamp01, mix, slam, smooth } from './boss-kit';
import { KunFight, type Gun } from './boss-kun-fight';
import { SEA, project } from './boss-kun-rig';
import { Nail } from './boss-kun-chain';

const pan=(x:number)=>Math.max(-.8,Math.min(.8,(x-450)/620));
/** 起落的缓动：猛地出去，慢慢停。 */
const burst=(k:number)=>1-(1-clamp01(k))**3;
const dive=(k:number)=>clamp01(k)**2.4;

/** 一段时间里每帧推进。k 从 0 走到 1。 */
function* over(f:KunFight,sec:number,fn:(k:number,t:number)=>void):Co {
  for(let t=0;t<sec;) { yield; t+=f.w.dt; fn(Math.min(1,t/sec),t); }
}

// ------------------------------------------------------------ 姿势

/** 从云海里探出大半个身子，正脸对着我们，城在它脑后。 */
const BIG=1.5, REST_Y=436, REST_P=.36;
function hover(f:KunFight,t:number,x=450,y=REST_Y) {
  f.aim({x:x+46*Math.sin(t*.6),y:y+12*Math.sin(t*1.1),z:0,pitch:REST_P+.03*Math.sin(t*.9),yaw:.05*Math.sin(t*.5),
    roll:.07*Math.sin(t*.8),curl:.16*Math.sin(t*.45),arch:.28,size:BIG,flap:.13,jaw:0});
}

/** 沉回云底，只剩影子。 */
function* sink(f:KunFight,sec=.75):Co {
  const {w,pose:p}=f, x=p.x, y=p.y, z=p.z, a=p.pitch;
  f.solid=false; f.loosenSide=0;
  f.cut();
  w.sfx('boss:wave',{vol:.8,pan:pan(x)});
  f.ring(project({x,y,z:SEA}).x,project({x,y,z:SEA}).y,.8,300);
  yield* over(f,sec,k=>f.aim({x,y:y+30*k,z:mix(z,-1150,dive(k)),pitch:mix(a,.15,smooth(k)),roll:0,jaw:0,arch:.1}));
}

/** 云底的暗影先游过来，那片云鼓起来，它再顶破云海撞出来。 */
function* breach(f:KunFight,x:number,o:{from?:number;wind?:number;y?:number;calm?:boolean;out?:()=>void}={}):Co {
  const {w,g}=f, side=o.from??(x>450?-1:1), y=o.y??REST_Y, wind=(o.wind??1.05)*g.difficulty.warn;
  f.solid=false; f.loosenSide=0;
  f.place({x:450-side*620,y:760,z:-1120,yaw:side*1.1,pitch:.05,roll:side*.2,curl:side*.5,arch:0,size:BIG,flap:.2,jaw:0});
  // 贴着云底游过来，经过的地方云往上拱。
  yield* over(f,.95,(k,t)=>{
    f.aim({x:mix(450-side*620,x,smooth(k)),y:mix(760,y+120,smooth(k)),z:-1080+120*k,yaw:side*1.1*(1-smooth(k*1.1)),roll:side*.2*(1-k)});
    if(Math.floor(t*5)!==Math.floor((t-w.dt)*5)) { const c=project({x:f.pose.x,y:f.pose.y,z:SEA}); f.ring(c.x,c.y,.5,190); }
  });
  const c=project({x,y:y+130,z:SEA});
  // 蓄势用风声，渐强到顶破云海时；水浪声留给撞出来那一下。
  w.sfx('boss:gale',{vol:.8,pan:pan(c.x),take:2});
  yield* over(f,wind,(k,t)=>{
    f.aim({x,y:y+120-60*k,z:mix(-960,-700,k*k),pitch:mix(.05,1.05,k)});
    f.billow=9+26*k;
    w.fx.push(c.x,c.y,0,-500*k,170);
    if(Math.floor(t*7)!==Math.floor((t-w.dt)*7)) {
      f.ring(c.x,c.y,.35+.7*k,150+260*k);
      for(let i=0;i<8;i++) { const a=w.fx.rng.next()*TAU, r=170*Math.sqrt(w.fx.rng.next());
        w.r.partLow.emitRaw(c.x+Math.cos(a)*r*1.5,c.y+Math.sin(a)*r,Math.cos(a)*40,-60-90*k,.9,.8,-20,22,60,a,.3,.75,.84,.9,.4,.9,.95,.97,PK.SmokeShape); }
    }
  });
  f.cut();
  f.solid=true;
  w.sfx('boss:cry_kun',{pan:pan(x)});
  let out=false;
  yield* over(f,.5,k=>{
    const q=burst(k);
    f.aim({x,y:mix(y+60,y-20,q),z:mix(-700,150,q),pitch:mix(1.05,1.12,q),arch:.5,flap:.25,jaw:.0});
    f.finLift=.7*q;
    if(!out && f.pose.z>SEA+140) {
      out=true; o.out?.();
      f.splash(c.x,c.y,1.25);
      slam(w,c.x,c.y,1,{dirY:-1,sound:'boss:wave',take:1});
      if(!o.calm) spray(f,c.x,c.y+60);
    }
  });
  f.billow=11;
  yield* over(f,.55,k=>{ hover(f,w.t,x,y); f.finLift=.7*(1-smooth(k)); });
}

/** 带起来的水珠成两圈散开，圈上留着口子。 */
function spray(f:KunFight,x:number,y:number) {
  const {w}=f, n=Math.round((f.body.data.phase>=4?26:20)*w.difficulty.quantity), gap=w.rng.range(.5,PI-.5);
  for(const lap of [0,1]) for(let i=0;i<n;i++) {
    const a=i*TAU/n+lap*.12, d=Math.abs(Math.atan2(Math.sin(a-gap),Math.cos(a-gap)));
    if(d<.3) continue;
    f.shoot(x+Math.cos(a)*90,y+Math.sin(a)*60,a,lap?118:165,{shape:lap?'orb':'big',color:'cyan',size:lap?8:13});
  }
}

// ------------------------------------------------------------ 第一段的招

/** 头往后仰，拿整张脸压下来。压不死就翻着身子往回退，低的那一侧链子松了。 */
function* ram(f:KunFight,side:number,o:{wind?:number;rest?:number}={}):Co {
  const {w,g}=f, wind=(o.wind??1)*g.difficulty.warn, x=450+side*205;
  f.cut();
  w.sfx('boss:inhale',{vol:.9,pan:pan(x),lead:wind});
  yield* over(f,wind,k=>{
    const q=smooth(k);
    f.aim({x:mix(450,x,q),y:REST_Y-170*q,z:mix(0,-270,q),pitch:REST_P+.45*q,yaw:-side*.2*q,roll:-side*.32*q,arch:.28+.7*q,curl:side*.3*q,flap:.1});
    f.finLift=.9*q;
  });
  f.solid=true;
  w.sfx('rush',{vol:1,pan:pan(x)});
  f.cut();
  yield* over(f,.36,k=>{
    const q=dive(k);
    f.aim({x,y:mix(REST_Y-170,700,q),z:mix(-270,60,q),pitch:mix(REST_P+.45,.34,q),yaw:-side*.08,roll:-side*.1,arch:mix(.98,-.1,q),curl:side*.1});
    f.finLift=.9-1.3*q;
  });
  const hit=project({x,y:950,z:0});
  slam(w,hit.x,1010,1,{sound:'boss:wave',take:1});
  f.splash(hit.x,1000,1.1);
  f.pain=.25;
  // 云浪从落点往两边推，往空着的那一侧留一条缝。
  const n=Math.round(9*w.difficulty.quantity);
  for(let i=0;i<n;i++) for(const lap of [0,1]) {
    const a=-PI*(.06+.88*i/(n-1));
    f.shoot(hit.x,1040,a,(lap?230:170),{shape:'petal',color:'cyan',size:9});
  }
  yield* over(f,.22,()=>{});
  f.solid=false;
  yield* rollOver(f,-side||1,o.rest??1.55,(k)=>f.aim({x:mix(x,450,smooth(k)),y:mix(700,REST_Y,smooth(k*1.4)),z:mix(60,0,k),pitch:mix(.34,REST_P,smooth(k*1.3))}));
  f.solid=true;
}

/** 侧过身子缓一口气。side 是往下沉的一侧，那边的链子垂下来，这时候才拔得动。 */
function* rollOver(f:KunFight,side:number,sec:number,move:(k:number)=>void):Co {
  const {w}=f;
  f.cut();
  w.sfx('boss:hinge',{vol:.7,pan:side*.5});
  f.loosenSide=side;
  yield* over(f,sec,k=>{
    move(k);
    f.aim({roll:side*.36*smooth(k*4)*smooth((1-k)*4),yaw:0,arch:.2,curl:side*.12,jaw:.0});
    f.finLift=.2*side;
  });
  f.loosenSide=0;
  f.cut();
}

/** 潜下去掉个头，尾巴从云里竖起来，砸在一侧。另一侧和下面是空的。 */
function* slap(f:KunFight,side:number):Co {
  const {w,g}=f, x=450+side*165;
  f.solid=false;
  f.place({x,y:-520,z:-1150,yaw:PI,pitch:0,roll:0,curl:0,arch:0,size:2.05,flap:0,jaw:0});
  const c=project({x,y:300,z:SEA});
  yield* over(f,.5,k=>{ f.aim({x,y:-520,z:mix(-1150,-820,k)}); if(k<.1) f.ring(c.x,c.y,.6,260); });
  f.cut();
  w.sfx('boss:wave',{vol:.9,pan:pan(x)});
  f.splash(c.x,c.y,.7);
  // 蓄：尾巴越抬越高，影子罩住半边天。
  yield* over(f,.95*g.difficulty.warn,k=>{
    const q=burst(k);
    f.aim({x,y:-560,z:mix(-820,-330,q),pitch:mix(0,-.18,q),arch:mix(0,-1.15,q),roll:side*.1*q,flap:.05});
  });
  f.solid=true;
  w.sfx('rush',{vol:1,pan:pan(x)});
  f.cut();
  yield* over(f,.2,k=>{ const q=dive(k); f.aim({x,y:-560+150*q,z:mix(-330,-160,q),pitch:mix(-.18,.02,q),arch:mix(-1.15,.24,q)}); });
  const y=640;
  slam(w,x,y,1,{sound:'boss:drum'});
  f.splash(x-150,y,.9); f.splash(x+150,y,.9);
  wave(f,y+30,side);
  yield* over(f,.42,()=>{});
  f.solid=false;
  yield* over(f,.55,k=>f.aim({z:mix(-160,-1150,dive(k)),y:-410-200*k,arch:.2}));
}

/** 拍出来的云浪横着推下来，每道浪上有两处塌下去的口子。 */
function wave(f:KunFight,y:number,side:number) {
  const {w}=f, holes=[w.rng.range(.1,.4),w.rng.range(.6,.9)];
  f.body.run((function*():Co {
    for(let row=0;row<3;row++) {
      const n=19;
      for(let i=0;i<n;i++) {
        const u=(i+.5)/n;
        if(holes.some(h=>Math.abs(u-h)<.095)) continue;
        f.shoot(u*900,y-46*Math.sin(u*PI),PI/2+(u-.5)*.16,150+row*12,{shape:row%2?'petal':'orb',color:row===1?'blue':'cyan',size:row%2?9:10});
      }
      holes[0]=clamp01(holes[0]+.07*side); holes[1]=clamp01(holes[1]+.07*side);
      yield* f.g.wait(.42);
    }
  })());
}

/** 换气。水柱冲上去，隔一会儿成排落下来，落点跟着它的身子晃。 */
function* spout(f:KunFight,sec=2.6):Co {
  const {w}=f;
  f.cut();
  w.sfx('boss:inhale',{vol:.7,pan:pan(f.pose.x),lead:.45});
  yield* over(f,.45,k=>{ hover(f,w.t); f.aim({arch:.28+.35*k,pitch:REST_P-.1*k}); });
  w.sfx('boss:wave',{vol:1,pan:pan(f.pose.x),take:1});
  let next=0, row=0;
  yield* over(f,sec,(k,t)=>{
    hover(f,w.t);
    const v=f.rig.skin(.31,0,6), c=project(v);
    if(k<.7) for(let i=0;i<6;i++) w.r.partHigh.emitRaw(c.x+w.fx.rng.range(-9,9),c.y,w.fx.rng.range(-130,130),-w.fx.rng.range(620,980),w.fx.rng.range(.5,.9),1.2,1300,w.fx.rng.range(4,8),2,0,0,.75,1.05,1.2,.8,.35,.6,.8,PK.Dot);
    if(t<next) return;
    next=t+.27/w.difficulty.aggression; row++;
    const gap=.5+.36*Math.sin(row*.62+f.pose.x*.01);
    for(let i=0;i<11;i++) {
      const u=(i+.5+(row%2)*.5)/11.5;
      if(Math.abs(u-gap)<.115) continue;
      f.shoot(u*900,-24-((i*37)%50),PI/2,205,{shape:'orb',color:'cyan',size:8});
    }
  });
}

function* first(f:KunFight):Co {
  const {w}=f;
  let n=0;
  for(;;) {
    const side=w.player.x<450?-1:1;
    yield* spout(f,n?2.2:1.8);
    yield* ram(f,side);
    yield* ram(f,-side,{wind:.8});
    yield* sink(f);
    yield* slap(f,w.player.x<450?-1:1);
    if(n) yield* slap(f,w.player.x<450?-1:1);
    yield* breach(f,w.player.x<450?330:570);
    n++;
  }
}

// ------------------------------------------------------------ 第二段：负城

const CLOSE=2.75;
/** 背上某处此刻在画面的哪一行。 */
const rowOf=(f:KunFight,s:number)=>project(f.rig.at(s)).y;

function* second(f:KunFight):Co {
  const {w,g}=f;
  f.body.run(barrage(f));
  for(let lap=0;;lap++) {
    // 从上头的云里钻出来，贴着我们底下游过去。
    f.solid=false;
    f.place({x:450,y:-640,z:-900,yaw:0,pitch:.06,roll:0,curl:0,arch:0,size:CLOSE,flap:.05,jaw:0});
    f.cut();
    let y=-590, done=0, tail=false;
    const goal=2650;
    w.sfx('boss:cry_kun',{vol:.8});
    f.flow=230;
    let t=0;
    while(y<goal) {
      yield;
      const dt=w.dt; t+=dt;
      const rise=smooth(t/1.4);
      f.onBack=rise*.8; f.fog=.25-.1*rise;
      // 三排钉子轮流到眼前。到了就翻身。
      const s=[.225,.485,.655][done], at=done<3?rowOf(f,s):0;
      // 重炮开火时它绷住身子慢下来，炮弹落在哪块皮肉上看得准。
      const braced=f.shells.length>0||f.guns.some(q=>q.heavy&&q.charge>.7);
      const speed=(done<3&&at>60?150:260)*(braced?.35:1);
      y+=speed*dt;
      f.aim({y,z:mix(-900,-150,rise),x:450+26*Math.sin(t*.7),roll:.08*Math.sin(t*.9),curl:.05*Math.sin(t*.5)});
      if(done<3 && at>460) {
        const a=f.nails[done*2], b=f.nails[done*2+1];
        if(!a.out||!b.out) {
          const side=a.out?1:b.out?-1:(w.player.x<450?1:-1)*(done%2?-1:1);
          w.sfx('boss:cry_kun',{vol:.5});
          const x=f.pose.x;
          f.loosenRow=done;
          yield* rollOver(f,side,2.15,()=>{ y+=52*w.dt; f.aim({y,x:x-side*120}); });
          f.loosenRow=-1;
        }
        done++;
      }
      // 尾柄过去的时候尾巴一挑，半边尾鳍从云里翻上来。
      if(!tail && rowOf(f,.9)>40) {
        tail=true;
        const side=w.player.x<450?-1:1;
        w.sfx('boss:wave',{pan:side*.6});
        yield* over(f,1.05*g.difficulty.warn,k=>{ y+=150*w.dt; f.aim({y,roll:-side*.62*smooth(k),arch:-.3*smooth(k)}); });
        f.solid=true;
        w.sfx('rush',{vol:1,pan:side*.6});
        yield* over(f,.3,k=>{ y+=520*w.dt; f.aim({y,roll:-side*.62+side*.5*dive(k),arch:-.3+.5*dive(k)}); });
        const c=project(f.rig.at(.9));
        slam(w,450+side*230,Math.min(1080,c.y),.8,{sound:'boss:drum'});
        f.splash(450+side*230,Math.min(1080,c.y),.9);
        spray(f,450+side*230,Math.min(1000,c.y));
        yield* over(f,.25,()=>{ y+=300*w.dt; f.aim({y}); });
        f.solid=false;
      }
    }
    f.onBack=0;
    // 影子从底下折回去，再来一趟。
    f.place({x:450,y:1500,z:-1050,yaw:PI,roll:0,arch:0,size:1.9,flap:.25});
    yield* over(f,1.3,k=>f.aim({y:mix(1500,-900,k),x:450+130*Math.sin(k*PI)}));
  }
}

/** 城上的炮。小炮成排交叉着打，重炮盯住人，缩一下炮口才打。 */
function* barrage(f:KunFight):Co {
  const {w,g}=f, live=(q:Gun)=>q.brokenAt===Infinity && !q.part.data.decorative && q.y>30 && q.y<760;
  yield* g.wait(1.6);
  for(let i=0;f.body.data.phase===2;i++) {
    const heavy=f.guns.find(q=>q.heavy && live(q) && q.y>90), small=f.guns.filter(q=>!q.heavy && live(q));
    if(heavy && i%2===0) g.fork(mortar(f,heavy));
    for(let j=0;j<4;j++) {
      for(const q of small) if(live(q)) {
        q.kick=1;
        const n=j%2?4:3;
        for(let k=0;k<n;k++) f.shoot(q.x+Math.cos(q.angle)*30,q.y+Math.sin(q.angle)*30,q.angle+(k-(n-1)/2)*.24,215,{shape:'orb',color:[.75,1.3,1.4],size:9});
        w.fx.burst(q.x+Math.cos(q.angle)*30,q.y+Math.sin(q.angle)*30,5,160,[2,1,.3],.22);
        w.sfx('enemy_shot',{vol:.35,pan:pan(q.x)});
      }
      yield* g.wait(.34/g.difficulty.aggression);
    }
    yield* g.wait((heavy?.8:.6)/g.difficulty.aggression);
  }
}
function* mortar(f:KunFight,q:Gun):Co {
  const {w,g}=f, ok=()=>q.brokenAt===Infinity && !q.part.data.decorative;
  w.sfx('boss:hinge',{vol:.5,pan:pan(q.x)});
  // 炮口的光越聚越亮，跟着人转。最后半秒往回一缩，就不再动了。
  yield* over(f,1.15*g.difficulty.warn,k=>{ q.charge=ok()?k*.72:0; });
  if(!ok()) return;
  w.sfx('boss:hinge',{vol:.8,pan:pan(q.x)});
  const x=w.player.x, y=w.player.y;
  yield* over(f,.42,k=>{ q.charge=ok()?.73+.27*k:0; });
  if(!ok()) { q.charge=0; return; }
  q.charge=0; q.kick=1.6;
  const mx=q.x+Math.cos(q.angle)*62*q.k, my=q.y+Math.sin(q.angle)*62*q.k;
  f.shells.push({x0:mx,y0:my,x,y,at:w.t,sec:.72});
  w.fx.burst(mx,my,20,300,[2.4,1.2,.4],.4);
  w.fx.impulse(0,-6);
  w.sfx('enemy_shot_big',{pan:pan(q.x)});
}

// ------------------------------------------------------------ 第三段：吸海

function gape(f:KunFight,t:number,jaw:number,y=430) {
  f.aim({x:450+30*Math.sin(t*.5),y:y+10*Math.sin(t*1.3),z:0,pitch:.74,yaw:.04*Math.sin(t*.6),roll:.05*Math.sin(t*.7),curl:.12*Math.sin(t*.4),arch:.3,size:BIG,flap:.1,jaw});
}
function* inhale(f:KunFight,sec:number,count:number):Co {
  const {w,g}=f, p=w.player, since=w.t;
  f.cut();
  // 按拍喊：「吞下去」落在嘴张到底、开始吸的那一刻。
  const open=.95*g.difficulty.warn;
  w.sfx('boss:inhale',{vol:1,lead:open+.35});
  const say=w.t-f.roared>=24 ? chant(w,'kun-inhale',open) : undefined;
  if(say) f.roared=w.t;
  yield* over(f,open,(k,t)=>{ say?.(t); gape(f,w.t,smooth(k)); f.suck=.35*k*k; f.throat=k*.8; f.finLift=.5*k; });
  w.sfx('boss:wave',{vol:.8});
  for(let i=0;i<count;i++) f.houses.push({x:i%2?760:140,y:1290+i*150,vx:0,vy:-190,angle:w.rng.range(-.5,.5),spin:(i%2?-1:1)*w.rng.range(.3,.6),size:1.05,seed:w.rng.next(),bornAt:w.t+i*.5,goneAt:Infinity});
  let next=.2, row=0, breath=.35;
  f.solid=true;
  for(let t=0;t<sec && f.choked<since;) {
    yield;
    const dt=w.dt; t+=dt;
    gape(f,w.t,1);
    f.suck=Math.min(1,.35+t*1.2); f.throat=.9+.12*Math.sin(t*19);
    f.flow=-190*f.suck; f.billow=26;
    // 吸气的录音只有 1.4 秒，一口接一口续到这招收住。
    if(t>breath && t<sec-.5) { breath+=1.25; w.sfx('boss:inhale',{vol:.8,lead:sec-t<1.4 ? sec-t : undefined}); }
    // 人也被往嘴里拖。离得越近拖得越狠，全力往下飞顶得住。
    const dx=f.mouth.x-p.x, dy=f.mouth.y-p.y, d=Math.hypot(dx,dy)||1, pull=f.suck*mix(170,84,clamp01((d-200)/700));
    if(p.alive) { p.x+=dx/d*pull*dt*.55; p.y+=dy/d*pull*dt; if(d<f.mouth.r*.75) w.sweepHit(f.body,p.x,p.y,60); }
    if(t<next) continue;
    next=t+.37/w.difficulty.aggression; row++;
    // 瓦片从下面和两边被卷上来，一排一个口子，口子慢慢挪。
    const gap=.5+.33*Math.sin(row*.47);
    for(let i=0;i<8;i++) {
      const u=(i+.5+(row%2)*.5)/8.5;
      if(Math.abs(u-gap)<.13) continue;
      drawn(f,u*900,1240+((i*53)%40),90);
    }
    if(row%2===0) for(const x of [-24,924]) drawn(f,x,700+((row*97)%360),110);
  }
  f.flow=60; f.billow=11;
}
/** 被气流带着走的瓦片，越靠近嘴越快，进了嘴就没了。 */
function drawn(f:KunFight,x:number,y:number,v:number) {
  const m=f.mouth, b=f.shoot(x,y,Math.atan2(m.y-y,m.x-x),v,{shape:'crystal',color:'amber',size:9,update(b,dt) {
    if(f.suck<=.05) return;
    const dx=m.x-b.x, dy=m.y-b.y, d=Math.hypot(dx,dy)||1;
    if(d<m.r*.55) return false;
    b.angle=Math.atan2(dy,dx);
    b.speed=Math.min(330,b.speed+(70+22000/d)*dt*f.suck);
  }});
  return b;
}

/** 噎住了。楼卡在喉咙里，它憋得眼睛都眯起来，好一会儿缓不过来。 */
function* choke(f:KunFight):Co {
  const {w}=f, m=f.mouth;
  f.suck=0; f.pain=1.4;
  f.cut();
  f.hurtBody(.2,'噎住');
  w.clearBullets(true);
  slam(w,m.x,m.y,.9,{dirY:-1,color:[1.6,.7,.3],sound:'boss:jaws'});
  for(const h of f.houses) if(h.sent===undefined && h.goneAt===Infinity) h.spat=true;
  f.openUntil=w.t+3.1;
  // 先合不上嘴，再咳两下。
  yield* over(f,1.1,(k,t)=>{ gape(f,w.t,.62+.1*Math.sin(t*26)*(1-k)); f.throat=.35; f.aim({arch:.7,roll:.12*Math.sin(t*17)*(1-k)}); });
  for(let i=0;i<2;i++) {
    w.sfx('boss:cry_kun',{vol:.6});
    yield* over(f,.5,k=>{ gape(f,w.t,i?.5-.5*k:.4+.5*Math.sin(k*PI)); f.aim({z:90*Math.sin(k*PI),pitch:.74-.25*Math.sin(k*PI)}); });
    for(let j=0;j<20;j++) w.r.partHigh.emitRaw(m.x,m.y,w.fx.rng.range(-380,380),w.fx.rng.range(80,560),1.2,1,260,5,2,j,4,.9,.5,.2,1,.4,.15,.05,PK.Shard);
  }
  f.throat=0;
  yield* rollOver(f,f.nails[0].out?1:-1,1.7,()=>hover(f,w.t));
}

/** 没噎住，一肚子的云连楼带瓦全吐出来。嘴边先鼓起来，喉咙从青转白。 */
function* spew(f:KunFight):Co {
  const {w,g}=f, m=f.mouth;
  f.cut();
  w.sfx('boss:inhale',{vol:.6,lead:.75*g.difficulty.warn});
  yield* over(f,.75*g.difficulty.warn,(k,t)=>{ gape(f,w.t,1-.75*smooth(k),390); f.aim({size:BIG+.12*k,arch:.3+.6*k}); f.suck=.4*(1-k); f.throat=1+1.2*k; w.fx.shake(.02*(t>0?1:0)); });
  f.cut();
  w.sfx('boss:cry_kun',{vol:1}); w.sfx('boss:wave',{vol:1,take:1});
  slam(w,m.x,m.y+40,.8,{dirY:1,sound:'boss:wave'});
  let next=0, row=0;
  const aim=Math.atan2(w.player.y-m.y,w.player.x-m.x), lean=aim>PI/2?-1:1;
  for(const h of f.houses) if(h.sent===undefined && h.goneAt===Infinity) { h.spat=true; h.vy=360; h.vx=(h.x-450)*.5; }
  f.houses.push({x:m.x,y:m.y+30,vx:Math.cos(aim)*430,vy:Math.sin(aim)*430,angle:0,spin:3,size:.95,seed:w.rng.next(),bornAt:w.t-1,goneAt:Infinity,spat:true});
  yield* over(f,1.7,(k,t)=>{
    gape(f,w.t,1,480); f.aim({z:60,pitch:.62});
    f.suck=-(1-smooth((k-.6)*2.5)); f.throat=2*(1-k); f.flow=520*(1-k);
    if(w.player.alive) w.player.y=Math.min(1160,w.player.y+120*dtOf(f)*(1-k));
    if(t<next) return;
    next=t+.15/w.difficulty.aggression; row++;
    // 几股气流扭着转，股与股之间一直留着空。
    for(let i=0;i<7;i++) {
      const a=PI/2+(i-3)*.36+lean*.34*Math.sin(row*.3);
      f.shoot(m.x+Math.cos(a)*70,m.y+Math.sin(a)*50,a,285,{shape:i%2?'big':'petal',color:i%2?'cyan':'white',size:i%2?12:9});
    }
  });
  f.suck=0; f.throat=0; f.flow=60;
  yield* rollOver(f,f.nails[0].out?1:-1,1.75,()=>hover(f,w.t));
}
const dtOf=(f:KunFight)=>f.w.dt;

function* third(f:KunFight):Co {
  const {w}=f;
  for(let i=0;;i++) {
    const before=f.chokes;
    yield* inhale(f,i?5.4:6,i?3:2);
    if(f.chokes>before) yield* choke(f); else yield* spew(f);
    yield* ram(f,w.player.x<450?-1:1,{wind:.8,rest:1.3});
    if(i) yield* spout(f,1.6);
  }
}

// ------------------------------------------------------------ 第四段

/** 断链子先被甩到身后，再跟着它拧身子抡过来。 */
function* whip(f:KunFight,side:number):Co {
  const {w,g}=f, n=f.nails[side<0?0:1], q={nail:n,x:n.b.x,y:n.b.y,angle:side<0?PI*.98:PI*.02,was:0,len:120,hot:false};
  q.was=q.angle;
  f.flails.push(q);
  f.cut();
  w.sfx('boss:hinge',{pan:side*.6});
  const a0=side<0?PI*1.02:-PI*.02, a1=side<0?-.02*PI:PI*1.02;
  try {
    yield* over(f,.8*g.difficulty.warn,k=>{ hover(f,w.t,450-side*70*smooth(k),300); f.aim({yaw:side*.34*smooth(k),roll:-side*.3*smooth(k)}); q.len=mix(120,690,smooth(k)); q.angle=a0+side*.16*Math.sin(k*9)*(1-k)-side*.2*smooth(k)*-1; });
    q.hot=true;
    w.sfx('rush',{vol:1,pan:side*.6}); w.sfx('boss:bronze',{vol:.7,pan:side*.6});
    f.cut();
    const from=q.angle; let next=0;
    yield* over(f,.62,k=>{ hover(f,w.t,450+side*90*smooth(k),300); f.aim({yaw:-side*.4*smooth(k),roll:side*.2*smooth(k)}); q.angle=mix(from,a1,smooth(k));
      // 链子扫过的地方甩下一串碎铜。
      if((next-=w.dt)<=0) { next=.05; const c=Math.cos(q.angle), d=Math.sin(q.angle); for(const l of [.62,.98]) f.shoot(n.b.x+c*q.len*l,n.b.y+d*q.len*l,q.angle+side*-.5,l>.9?120:80,{shape:'crystal',color:'amber',size:9}); }
    });
    q.hot=false;
    yield* over(f,.3,k=>{ q.len=mix(690,90,k); hover(f,w.t); });
  } finally { f.flails.splice(f.flails.indexOf(q),1); }
}

function* fourth(f:KunFight):Co {
  const {w}=f;
  // 每一轮都是：撞、抡、再狠狠压下来，把自己撞懵，大钉的链子才软下来。
  for(let i=0;;i++) {
    const side=w.player.x<450?-1:1;
    yield* whip(f,side);
    yield* ram(f,w.player.x<450?-1:1,{wind:.7,rest:.5});
    if(i) yield* whip(f,-side);
    yield* dazed(f);
    yield* sink(f,.55);
    yield* breach(f,w.player.x<450?340:560,{wind:.75});
  }
}
/** 一头撞在云海上，脑门上的大钉震松了，露着让人拔。 */
function* dazed(f:KunFight):Co {
  const {w}=f, step=f.crownStep;
  yield* over(f,.6*w.difficulty.warn,k=>{ const q=smooth(k); f.aim({x:450,y:REST_Y-190*q,z:mix(0,-300,q),pitch:REST_P+.45*q,yaw:0,roll:0,arch:.3+.8*q,curl:0}); f.finLift=1.1*q; });
  w.sfx('rush',{vol:1});
  f.solid=true;
  f.cut();
  yield* over(f,.34,k=>{ const q=dive(k); f.aim({x:450,y:mix(REST_Y-190,500,q),z:mix(-300,40,q),pitch:mix(REST_P+.45,.5,q),arch:mix(1.1,0,q)}); f.finLift=1.1-1.5*q; });
  slam(w,450,900,1,{sound:'boss:wave',take:1});
  f.splash(450,880,1.2);
  spray(f,450,880);
  yield* over(f,.2,()=>{});
  f.solid=false;
  f.crownLoose=true; f.pain=.5;
  f.openUntil=w.t+2.4;
  f.cut();
  const t0=w.t;
  while(w.t<t0+2.4 && f.crownStep===step) { yield; const t=w.t-t0; f.aim({x:450+8*Math.sin(t*5),y:460+10*Math.sin(t*2),z:0,pitch:.56,roll:.06*Math.sin(t*4),arch:.15,flap:.05}); }
  f.crownLoose=false;
  f.cut();
  yield* over(f,.6,()=>hover(f,w.t));
  f.solid=true;
}

// ------------------------------------------------------------ 开场和收场

function* opening(f:KunFight):Co {
  const {w,g}=f;
  f.show=0;
  f.place({x:450,y:760,z:-1150,yaw:.4,pitch:0,roll:0,curl:.3,arch:0,size:BIG,flap:.15,jaw:0});
  const n=f.tether=new Nail(0,0,0,1);
  const place=(drop:number)=>{ n.a.x=450+6*Math.sin(w.t*1.3); n.a.y=700+drop; n.a.z=0; n.b.x=450; n.b.y=-60; n.b.z=0; n.slack=.02; };
  place(0);
  g.music(null,1.2);
  f.score.prepare(1);
  f.body.run((function*():Co { while(f.tether) { n.step(w.dt,Math.sin(w.t*3)*.4); f.aim({x:450+90*Math.sin(w.t*.35),yaw:.4+.3*Math.sin(w.t*.3)}); yield; } })());
  yield* over(f,1.3,k=>{ f.show=k; });
  g.caption('小满','这条铁链绷得这么紧，下面拴着什么？',3);
  // 等人自己去拉。六秒没动，它自己就醒了。
  yield* g.until(()=>f.tetherPulled,6);
  const pulled=f.tetherPulled;
  n.twang=0;
  w.journal.event(pulled?'拉动铁链':'铁链自响');
  slam(w,450,690,.6,{dirY:-1,sound:'boss:bronze'});
  f.splash(450,690,.8);
  w.sfx('boss:cry_kun',{vol:.7});
  f.pain=1;
  // 底下有东西把链子往回一拽，影子大起来了。
  yield* over(f,1.5,k=>{ place(-130*Math.sin(k*PI)*(1-k)+520*dive(k)); f.aim({z:mix(-1150,-860,k),y:760-240*k,yaw:.4*(1-k)}); f.billow=9+20*k; });
  f.tether=undefined;
  f.place({x:450,y:520,z:-900,yaw:0,pitch:.3,roll:0,curl:0,arch:.1,size:BIG,flap:.12,jaw:0});
  yield* breach(f,450,{wind:.6,calm:true,out:()=>f.score.play(1)});
  const talk=function*(who:string,text:string,sec:number):Co { g.caption(who,text,sec); yield* over(f,sec,()=>hover(f,w.t)); };
  yield* over(f,shout(w,'kun-1')+.2,()=>hover(f,w.t));
  yield* talk('小满','天城的钉子，全扎在它身上！我给它拔掉！',3);
}

/** 大钉一离身，鱼身一片片化成光，两鳍伸开成了翅膀。最后停在大鹏开场的位置上。 */
function* rebirth(f:KunFight,won:boolean):Co {
  const {w,g}=f, n=f.nails[6];
  f.solid=false; f.suck=0; f.throat=0; f.loosenSide=0; f.ready=false;
  f.shells.length=0; f.flails.length=0;
  f.score.finish();
  for(const h of f.houses) h.spat=true;
  w.clearBullets(true);
  w.brush.interrupt();
  f.cut();
  // 拖过了时限，它自己把最后一颗钉子挣断。
  if(!n.out) f.pull(n,w.player.x<450?-.6:.6,-.8);
  for(const q of f.nails) if(!q.out) f.pull(q,q.side,-.4);
  if(won) shout(w,'kun-end'); else g.caption('鲲','最后这一颗，我自己挣断它。',2.6);
  // 松快下来，慢慢浮平。整条鱼头一回都在画面里。
  const y0=f.pose.y, p0=f.pose.pitch;
  let slid=0;
  yield* over(f,2.9,k=>{ const q=smooth(k); f.relief=1.3;
    // 没了钉子，三块城一块接一块从背上滑下去，掉进云里。
    for(let i=0;i<3;i++) { const u=clamp01((k-.12-.13*i)/.58); f.shed[i]=u*u*.6+u*.4; if(u>0 && slid===i) { slid++; w.sfx('boss:wave',{vol:.6,pan:i%2?.5:-.5}); w.fx.shake(.12); } }
    f.aim({x:450,y:mix(y0,450,q),z:0,pitch:mix(p0,.04,q),roll:.1*Math.sin(k*PI*2),curl:.12*Math.sin(k*PI),arch:-.1*Math.sin(k*PI),yaw:0,size:mix(BIG,.9,q),flap:.2,jaw:0}); f.finLift=.25*Math.sin(k*PI); });
  w.sfx('metamorph_wings');
  // 云海的卷动对齐到大鹏那边的算法，换人时底图不跳。
  const drift=((f.scroll-w.t*46)%1350+1350)%1350-1350;
  f.flow=0;
  let flapped=false, beaten=false;
  yield* over(f,6,(k,t)=>{
    f.morph=k*.999; f.relief=1.3*(1-k); f.scroll=w.t*46+drift*(1-smooth(k));
    f.fog=mix(.25,.2,k); f.billow=mix(f.billow,15,.05);
    f.aim({x:450,y:mix(450,250,smooth(k/.6)),z:0,pitch:.04,size:.9,roll:0,curl:0,arch:0,flap:.12});
    f.finLift=.2*Math.sin(t*2);
    // 翅膀先高高扬起，再狠狠扇一下。
    f.wingBeat=-.7*smooth((k-.5)/.2)*(1-smooth((k-.76)/.05))+.75*smooth((k-.76)/.05)*(1-smooth((k-.82)/.16));
    // 录音起音要 0.1 秒，比下扇的画面早一点放。
    if(!beaten && k>.77) { beaten=true; w.sfx('boss:wingbeat',{take:2}); }
    if(!flapped && k>.79) {
      flapped=true;
      slam(w,450,330,.9,{dirY:1,color:[1.8,1.4,.6],sound:'boss:wingbeat'});
      f.ring(450,300,1.3,620); f.ring(450,300,.9,420);
      w.fx.push(450,400,0,900,420);
      for(let i=0;i<70;i++) { const a=w.fx.rng.next()*TAU, v=w.fx.rng.range(140,620); w.r.partHigh.emitRaw(450+Math.cos(a)*150,260+Math.sin(a)*70,Math.cos(a)*v,Math.sin(a)*v*.8,w.fx.rng.range(1,2.1),1.3,60,w.fx.rng.range(7,13),4,a,w.fx.rng.range(-4,4),1.5,1.2,.6,1,1,.5,.1,PK.Leaf); }
    }
  });
  f.morph=1; f.wingBeat=0; f.relief=0; f.houses.length=0;
  const still=(t:number)=>{ f.scroll=w.t*46; f.wingBeat=.02*Math.sin(t*2.7); };
  yield* over(f,.5,(_,t)=>still(t));
  shout(w,'heng-0');
  yield* over(f,.35,(_,t)=>still(t));
  f.decreeAt=w.t;
  yield* over(f,.2,(_,t)=>still(t));
  slam(w,450,240,.8,{dirY:1,color:[2,.4,.25],sound:'boss:bronze'});
  w.sfx('boss:drum');
  yield* over(f,1.9,(k,t)=>{ still(t*(1-k)); });
  f.wingBeat=0;
}

export const Kun:EnemyDef={
  sprite:'boss-kun-city', hp:1, score:60000, noCollide:true, radius:46,
  boss:{name:'衡天 · 鲲',phases:4,music:'boss-kun'},
  *ai(e,g) {
    const f=new KunFight(g,e), from=e.data.startPhase??1;
    f.start();
    e.invulnerable=e.data.decorative=true;
    // 直接从后面练起时，前面该拔掉的钉子已经拔掉了。
    for(const i of [[],[],[1],[1,0,3,2],[1,0,3,2,5,4]][from]) f.nails[i].outAt=-99;
    if(from===1) yield* opening(f);
    else {
      f.score.play(from);
      f.show=1;
      if(from===2) f.place({x:450,y:-900,z:-900,yaw:0,pitch:.06,size:CLOSE});
      else f.place({x:450,y:REST_Y,z:0,yaw:0,pitch:REST_P,arch:.28,size:BIG});
    }
    f.ready=true; f.solid=from!==2;
    if(from<=1) yield* g.phase(e,{hp:1050,time:60},()=>first(f));
    if(from<=2) {
      if(from<2) { f.nails[1].out||f.pull(f.nails[1],.7,.5); }
      f.dusk=.25;
      yield* sink(f,.6);
      yield* g.phase(e,{hp:2100,time:72},()=>{ f.score.play(2); return second(f); });
      f.onBack=0; f.solid=false;
      for(const i of [0,2,3]) if(!f.nails[i].out) f.nails[i].outAt=w0(f);
    }
    f.dusk=.6;
    if(from<=3) {
      if(from<3) { f.place({x:450,y:520,z:-900,yaw:0,pitch:.3,size:BIG,curl:0,roll:0}); yield* breach(f,450,{wind:.6}); }
      yield* g.phase(e,{hp:1700,time:60},()=>{ f.score.play(3); return third(f); });
      for(const q of f.nails) if(!q.out && q.side) q.outAt=w0(f);
    }
    f.dusk=.35; f.suck=0; f.throat=0; f.flow=60;
    g.caption('小满','就剩脑门上那颗大的了，再忍一下！',2.6);
    f.cut();
    yield* over(f,.6,()=>hover(f,f.w.t));
    f.solid=true;
    const won=yield* g.phase(e,{hp:1250,time:46},()=>{ f.score.play(4); return fourth(f); });
    yield* rebirth(f,won);
  },
};
/** 早就拔掉了，不再重演一遍飞出去的样子。 */
const w0=(f:KunFight)=>f.w.t-1.7;
