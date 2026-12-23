import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
export const PI = Math.PI;
const cadence = (g: G, seconds: number) => seconds / g.difficulty.aggression;
const down = PI/2;

// 过近时只掠过，不在机头出弹。蓄力期间停在原处，打掉或封住就能抢出空档。
export function clearShot(e:Enemy,g:G) {
  return g.player.alive && e.y+150 < g.player.y && e.x>=20 && e.x<=880;
}
function* charge(e:Enemy,g:G,sec:number,color:[number,number,number]):Co {
  e.glow=1.85;
  g.fx.charge(e.x,e.y,46,sec,color);
  yield* g.wait(sec);
  e.glow=1;
}
function* breakAway(e:Enemy,side:number):Co {
  e.run(e.tween('angle',-side*1.25,.48));
  yield* e.moveTo(450+side*590,e.y+235,1.52,'inQuad');
  // 留给世界正常回收，不把离场计为击破。
  e.vx=side*480;
}

// 在关卡作用域内观察点名。封住领队会暂停它的协程，光束仍需当帧撤掉。
export function* lockOn(g: G, e: Enemy): Co {
  e.data.cue = 'lockOn';
  e.data.weakWeapon = 'red';
  e.run(e.moveTo(e.x, 368, .72));
  yield* g.until(() => e.dead || e.sealed > 0, .75);
  if (!e.dead && !e.sealed && g.player.alive) {
    // 先停稳再取一次机心。标记与光束共享同一个落点和预警时钟。
    const { x, y } = g.player;
    const warn = 1.86, duration = .24;
    const mark = { x, y, warn: warn * g.difficulty.warn, elapsed: 0 };
    e.data.mark = mark;
    const beam = g.laser(e.x, e.y, Math.atan2(y - e.y, x - e.x), {
      follow: e, warn, duration, width: 14, color: 'red',
    });
    while (!e.dead && !e.sealed && mark.elapsed < mark.warn + duration) {
      mark.elapsed += g.dt;
      yield;
    }
    beam.kill();
    if (mark.elapsed < mark.warn) {
      g.fx.burst(x, y, 12, 160, [.45, 1.4, 1]);
      g.sfx('counter_success', { vol: .55 });
    }
  }
  e.data.cue = e.data.weakWeapon = undefined;
  if (!e.dead) e.run(e.moveTo(e.x < 450 ? -360 : 1260, -180, 1, 'inQuad'));
}

export const Lantern: EnemyDef = { sprite:'e_lantern', hp:16, score:180,
  *ai(e,g): Co { e.vy=100; for (;;) { e.vx=Math.sin(e.age)*20; yield* g.wait(cadence(g,3)); if(e.y<800) g.ring(e.x,e.y,5,90,{shape:'orb',color:'amber'}); } } };

// 三灯同起。护翼牵住主灯，任一侧被拆就失去那条灯穗，主灯熄灭则两侧立即停手。
export function lanternRank(g:G,kind:keyof typeof STAGE2_ENEMIES,side:number):Enemy[] {
  const lane=450+side*115;
  const warn=.54*g.difficulty.warn;
  let linked=true;
  const fleet=[0,-1,1].map(d=>{
    const x=lane+d*250, y=d ? 170 : 93;
    const def=d ? STAGE2_ENEMIES[kind] : Lantern;
    return g.spawn({...def,ai:undefined},x,-54,e=>{
      e.data.contentRole='normal';
      e.data.enemyType=d ? kind : 'lantern';
      e.data.weakWeapon=d ? 'blue' : 'red';
      if(!d){
        e.data.cue='lanternRank';
        e.scaleX=e.scaleY=1.8;
      }
      e.glow=2;
      g.fx.charge(x,y,56,warn,[1.65,1,.24]);
      e.run((function*():Co {
        yield* e.moveTo(x,y,.43,'outQuad');
        yield* g.until(()=>!linked);
        yield* breakAway(e,d || side);
      })());
    });
  });
  const [lamp,left,right]=fleet;
  left.data.linkTo=right.data.linkTo=lamp;
  g.fork((function*():Co {
    const live=(n:Enemy)=>!n.dead && !n.sealed;
    let next=g.t+warn, beat=0;
    try{
      while(live(lamp) && (live(left) || live(right))){
        lamp.data.shotArmor=live(left) && live(right) ? .4 : .8;
        if(g.t>=next){
          // 弧线先向内收，在灯下留出中缝，再分别回到原岸。三档共用同一条曲线。
          for(const n of [left,right])if(live(n) && clearShot(n,g)){
            const d=n===left ? -1 : 1;
            g.shoot(n.x,n.y,down+d*.45,368,{
              shape:beat ? 'orb' : 'ring',color:'amber',size:beat ? 10 : 14,
              angVel:-d*.21*g.difficulty.speed,life:4.8,
            });
          }
          if(++beat===(g.difficulty.intelligence ? 3 : 2))break;
          next+=.32;
        }
        yield;
      }
    }finally{
      linked=false;
      lamp.data.shotArmor=lamp.data.cue=undefined;
      for(const n of fleet){
        n.data.linkTo=n.data.weakWeapon=undefined;
        n.glow=1;
      }
    }
  })());
  return fleet;
}

// 货船压住一条纵线，铃鳗从两侧轮流应铃。先拆船可以同时停掉副弹。
export const Junk:EnemyDef={sprite:'e_junk',hp:84,ground:true,score:1000,drops:'ink',
  *ai(e,g):Co {
    e.vy=58;e.data.weakWeapon='red';
    yield* g.wait(.85);
    g.laser(e.x,e.y,down,{warn:1.35,duration:.65,width:10,color:'cyan',follow:e});
  }};

// 旋翼先斜切再停顿，预先记下机位。交叉队的前翼会沿同一方向补一针。
export const Rotor:EnemyDef={sprite:'e_rotor',hp:18,score:200,anim:16,
  *ai(e,g):Co {
    const dir=e.x<450 ? 1 : -1;
    const cross=e.data.crossFlight;
    const x=e.data.openBank ? e.x : e.x+dir*(cross?150:58);
    yield* e.moveTo(x,185+(e.data.order%3)*72,.78,'outQuad');
    const a=g.aim(e.x,e.y);
    yield* charge(e,g,.48*g.difficulty.warn,[.2,1.2,1.5]);
    if(clearShot(e,g)){
      g.shoot(e.x,e.y,a,365,{shape:'needle',color:'cyan',size:11});
      if(cross && e.data.order%3===0 && g.difficulty.intelligence>0){
        yield* g.wait(.29);
        if(clearShot(e,g))g.shoot(e.x,e.y,a,365,{shape:'needle',color:'cyan',size:11});
      }
    }
    yield* breakAway(e,e.data.openBank ? -e.data.openBank : cross ? dir : -dir);
  }};

// 纸鳐各守一列，先后两枚水滴走同一条弧线。按下游距离弯折，三档速度的水道形状一致。
export const PaperRay:EnemyDef={sprite:'e_paperray',hp:16,score:210,
  *ai(e,g):Co {
    const tide=e.data.tide;
    // 船工已经开道时，把回摆幅度限制在封锁水域内。
    const drift=e.data.openBank ? .2 : .55;
    yield* e.moveTo(e.x,202,.69,'outQuad');
    yield* charge(e,g,.38*g.difficulty.warn,[.2,1.2,1.5]);
    const y=e.y;
    const angle=(dy:number)=>down-tide*drift*Math.cos(dy/188);
    for(let i=0;i<2;i++){
      if(i)yield* g.wait(cadence(g,.34));
      if(clearShot(e,g))g.shoot(e.x,y,angle(0),315,{
        shape:'rice',color:'cyan',size:10,life:5.4,
        update(b){b.angle=angle(b.y-y);},
      });
    }
    yield* breakAway(e,e.data.openBank ? -e.data.openBank : e.x<450 ? -1 : 1);
  }};

export const BellEel:EnemyDef={sprite:'e_belleel',hp:20,score:320,
  *ai(e,g):Co {
    const boat:Enemy=e.data.leader;
    const dir=e.x<boat.x ? -1 : 1;
    yield* e.moveTo(boat.x+dir*(94+Math.floor((e.data.order-1)/2)*74),285,.86,'outQuad');
    const a=g.aim(e.x,e.y);
    yield* charge(e,g,.66*g.difficulty.warn,[1.6,1,.24]);
    if(clearShot(e,g)){
      g.shoot(e.x,e.y,a,320,{shape:'crystal',color:'amber',size:11});
      // 船还在就跟响一声。第二发沿原点名线向外偏，玩家可从二者之间穿过。
      if(!boat.dead && !boat.sealed && g.difficulty.intelligence>0){
        g.fx.burst(boat.x,boat.y,7,105,[1.7,1,.32]);
        g.shoot(e.x,e.y,a-dir*.32,105,{shape:'orb',color:'amber',size:10,accel:170,maxSpeed:330,
          update(){if(boat.dead || boat.sealed)return false;}});
      }
    }
    yield* breakAway(e,dir);
  }};

// 飞蛾逐笔尖，收翅时记下落点。镜鱼把这一笔投到对岸，破镜即可散去所有倒影。
export const Moth:EnemyDef={sprite:'e_moth',hp:18,score:220,anim:9,
  *ai(e,g):Co {
    const p=g.brush.pts;
    const ink=g.brush.active && p.length ? p[p.length-2] : undefined;
    const x=e.x+Math.max(-115,Math.min(115,(ink??e.x)-e.x));
    const y=204+e.data.order%2*68;
    const a=Math.atan2(Math.max(200,g.player.y-y),(ink??g.player.x)-x);
    const mirror:Enemy=e.data.leader;
    const reflect=mirror.data.enemyType==='mirrorfish' && !mirror.dead && !mirror.sealed && Math.abs(x-450)>70;
    // 进场时就在落点和倒影处聚光。记下机位后不再追人，慢速难度多留半拍。
    const delay=.54*g.difficulty.warn;
    e.glow=2;
    g.fx.charge(x,y,46,delay,[1.35,.38,1.7]);
    if(reflect)g.fx.charge(900-x,y,46,delay,[.28,1.3,1.5]);
    yield* e.moveTo(x,y,delay,'outQuad');
    e.glow=1;
    if(clearShot(e,g)){
      const counter=reflect && !mirror.dead && !mirror.sealed ? {kind:'mirror'} as const : undefined;
      g.shoot(e.x,e.y,a,295,{shape:'petal',color:'violet',size:12,counter});
      if(counter){
        g.shoot(900-e.x,e.y,PI-a,295,{shape:'petal',color:'cyan',size:12,counter,
          update(){if(mirror.dead || mirror.sealed)return false;}});
      }
    }
    yield* breakAway(e,e.x<450 ? -1 : 1);
  }};

export const MirrorFish:EnemyDef={sprite:'e_mirrorfish',hp:22,score:300,
  *ai(e,g):Co {
    e.data.weakWeapon='blue';
    if(e.data.brood)e.data.cue='mirrorPair';
    yield* e.moveTo(e.x,135,.5);
    e.glow=1.65;
    yield* g.wait(4.25);
    yield* breakAway(e,e.x<450 ? -1 : 1);
  },
  onDeath(e,g){g.fx.burst(e.x,e.y,20,155,[.28,1.3,1.5]);}};

export const LampBoat: EnemyDef = {sprite:'e_lampboat',hp:72,score:900,drops:'ink',
  *ai(e,g): Co {e.vy=120;e.data.weakWeapon='purple';for(;;){yield* g.wait(cadence(g,2.9));if(e.y<750)g.fan(e.x,e.y,PI/2,3,0.8,135,{shape:'orb',color:'amber'});}},
  onDeath(e,g){g.clearBullets();g.fx.shockwave(e.x,e.y,100,2,0.4);}};
// 钳口先后压住两条斜线，贴着钳心下方可等旋翼打完再出。
export const TaxCrab:EnemyDef={sprite:'e_taxcrab',hp:78,score:950,ground:true,
  *ai(e,g):Co {
    e.data.weakWeapon='red';
    const dir=e.x<450 ? 1 : -1;
    e.vy=45;e.vx=dir*64;
    yield* g.wait(1);
    e.vx=0;
    for(const side of [dir,-dir]){
      g.laser(e.x,e.y,down-side*.32,{warn:1.3,duration:.58,width:9,color:'red',follow:e});
      yield* g.wait(.42);
    }
  }};

// 网蛛先封一岸，靠另一岸可从网外绕过。网斜落在同一侧，不跟随机心。
export const NetSpider:EnemyDef={sprite:'e_netspider',hp:20,score:350,
  *ai(e,g):Co {
    e.data.weakWeapon='purple';
    const bank=e.x<450 ? -1 : 1;
    yield* e.moveTo(450+bank*295,182,.47*g.difficulty.warn);
    const angle=down+bank*.29;
    g.laser(e.x,e.y,angle,{warn:1.65,duration:.92,width:10,color:'violet',follow:e});
    // 网两侧先落梭珠，顺着两条线向外展开，给光束两边都留出走位空间。
    if(e.data.brood && clearShot(e,g))for(const side of [-1,1]){
      g.shoot(e.x,e.y,angle+side*.12,284,{
        shape:'ring',size:12,color:'violet',angVel:side*.12*g.difficulty.speed,life:4,
      });
    }
    yield* g.wait(1.65*g.difficulty.warn+.95);
    yield* breakAway(e,bank);
  }};

// 潮梭与岸边的浪线由同一段追逐脚本驱动。
export const TideShuttle: EnemyDef = {sprite:'e_tideshuttle',hp:14,score:240};

// 张伞时两排伞骨向外卷，伞下留白。收伞时沿伞柄方向落针。
export const Umbrella:EnemyDef={sprite:'e_umbrellaguest',hp:76,score:850,
  *ai(e,g):Co {
    e.data.weakWeapon='blue';
    yield* e.moveTo(e.x,160,.75);
    e.data.bodyPhase='伞开';
    yield* charge(e,g,.5*g.difficulty.warn,[1.35,.38,1.7]);
    for(let i=0;i<3;i++){
      if(clearShot(e,g))for(const side of [-1,1]){
        g.shoot(e.x,e.y,down+side*(.3-i*.08),260,{
          shape:'petal',size:11,color:'violet',angVel:side*.15*g.difficulty.speed,life:4.7,
        });
      }
      yield* g.wait(.27);
    }
    e.data.bodyPhase='伞合';
    e.run(e.tween('scaleX',.55,.35));
    yield* charge(e,g,.58*g.difficulty.warn,[.2,1.3,1.5]);
    if(clearShot(e,g))g.shoot(e.x,e.y,down,435,{shape:'needle',size:14,color:'cyan'});
    yield* breakAway(e,e.x<450 ? -1 : 1);
  }};
export const STAGE2_ENEMIES = {lantern:Lantern,junk:Junk,rotor:Rotor,moth:Moth,lampboat:LampBoat,paperray:PaperRay,taxcrab:TaxCrab,mirrorfish:MirrorFish,netspider:NetSpider,tideshuttle:TideShuttle,belleel:BellEel,umbrellaguest:Umbrella};
