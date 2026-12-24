import type { Co, G } from '../game/api';
import type { Mood } from '../types';
import type { Enemy } from '../game/enemy';
import type { StageDef } from './types';
import { lanternRank, lockOn, STAGE2_ENEMIES } from './stage2_enemies';
import { waveCheckpoint } from './checkpoints';
import { retreat } from './retreat';
import { Pagoda } from './boss-pagoda';
import { Mirage } from './boss-mirage';
import { intercept, lanternRun, rescue, spawnBoat, type Escort, type Mission } from './stage2_rescue';
import { chase, chaseWave, type ChaseWave } from './stage2_chase';
import { haul, type HaulWave } from './stage2_haul';
import { passage, type ForkWave, type Passage } from './stage2_fork';

const chapters=['渡灯','拆税舟','宝塔记忆','蜃还名'];
type Kind=keyof typeof STAGE2_ENEMIES;
type Formation='shoal'|'cross'|'bank'|'wake'|'lantern';
interface Attack {
  bodies:number;
  formation:Formation;
  main:Kind;
  leader?:Kind;
  lock?:boolean;
}
type Encounter=Attack | ForkWave | ChaseWave | HaulWave | {mission:Mission;bodies:number};

function wave(bodies:number,formation:Formation,main:Kind,leader?:Kind):Attack {
  return {bodies,formation,main,leader};
}

// 每章八个入口。领队算入本体预算，第四艘船身边的两只收网者不随难度增加。
const river:Encounter[][]=[
  [
    wave(5,'shoal','paperray'), {...wave(8,'cross','rotor'),lock:true}, wave(5,'bank','paperray','lantern'),
    {mission:'rope',bodies:0},
    wave(7,'wake','rotor','taxcrab'), wave(10,'shoal','paperray','rotor'),
    {...wave(8,'cross','rotor','lantern'),lock:true}, wave(9,'bank','paperray','lampboat'),
  ],
  [
    wave(6,'wake','belleel','junk'), {...wave(9,'bank','paperray','netspider'),lock:true}, wave(7,'cross','rotor','taxcrab'),
    {mission:'ferry',bodies:0},
    {haul:'cast',bodies:8,main:'belleel',leader:'junk'}, {haul:'turn',bodies:12,main:'paperray',leader:'taxcrab'},
    {haul:'return',bodies:9,main:'rotor',leader:'netspider'}, {haul:'out',bodies:8,main:'belleel',leader:'lampboat'},
  ],
  [
    wave(7,'bank','moth','mirrorfish'), wave(8,'shoal','rotor','umbrellaguest'), wave(6,'wake','moth','netspider'),
    {mission:'riverSeal',bodies:0},
    wave(8,'cross','moth','mirrorfish'), {fork:'mouth',bodies:10,main:'paperray',leader:'umbrellaguest'},
    {fork:'bend',bodies:8,main:'belleel',leader:'netspider'}, {fork:'exit',bodies:5,main:'moth',leader:'mirrorfish'},
  ],
  [
    chaseWave(8,'paperray','tideshuttle',-1,'p'), chaseWave(10,'rotor','lampboat',1),
    chaseWave(6,'moth','tideshuttle',1,'missile'),
    {mission:'pursuit',bodies:2},
    chaseWave(10,'rotor','mirrorfish',-1), chaseWave(12,'belleel','taxcrab',1),
    chaseWave(8,'paperray','tideshuttle',-1,'bomb'), wave(3,'lantern','lantern'),
  ],
];
export const STAGE2_ENCOUNTERS=river.flatMap((waves,c)=>waves.map(w=>({...w,chapter:chapters[c]})));

// 每场的配乐，# 是高点：领队带阵、救船、船工还击和第四章的潮头。其余场次收一点，听得见河水。
const peaks=['--###---','--###---','--###---','---#--#-'];

function entry(formation:Formation,i:number,count:number,side:number){
  const lane=450+side*160;
  const wing=i%2 ? 1 : -1;
  const rank=Math.floor(i/2);
  switch(formation){
    // 鱼群结阵，前两排擦肩交错，侧翼留出退路。
    case 'shoal':return {x:450+wing*(68+rank%4*76),y:-52-rank%4*28,gap:i%2 ? .41 : .07};
    case 'cross':return {x:450+wing*(285-rank%3*74),y:-52,gap:.32};
    case 'bank':return {x:450+side*(285-(i/(count-1))*570),y:-60,gap:.38};
    case 'wake':return {x:lane+wing*(65+rank%2*52),y:-60,gap:i%2 ? .6 : .17};
    // 金灯上游留一道空隙。直上可领泼墨，斜穿敌阵去对岸取追踪弹。
    case 'lantern':return {x:450+side*(i/(count-1)*290-200),y:-30,gap:.18};
  }
}

// 把敌阵的火力峰值放在领队抵达时。玩家提前清掉这一拨，下一拨直接进场。
export function* riverEncounter(g:G,w:Attack,side:number,escort?:Escort,openBank=0):Co {
  // 上一拨的慢弹还在过河时，推迟增援。清得快的玩家不必等计时器。
  if(w.formation!=='lantern' && g.bulletCount()>16) yield* g.until(()=>g.bulletCount()<12,1.5);
  const count=Math.round(w.bodies*g.difficulty.quantity);
  // 入阵靠哪一岸，就从那一岸起涌。整队共用水流，换岸不会带着弹道转向。
  const tide=openBank ? -openBank : g.player.x<400 ? 1 : g.player.x>500 ? -1 : side;
  // 镜鱼、网蛛从外岸领飞。飞蛾分双翼入场，前翼亮翅时领队还在场。
  const moths=w.main==='moth';
  const start=g.t;
  // 只有花灯领队的两阵抽前排合攻。第二阵点名者仍在原岸、原时刻独自进场。
  const rank=w.leader==='lantern';
  const fleet:Enemy[]=rank ? lanternRank(g,w.main,side) : [];
  if(rank)yield* g.wait(w.lock ? .72 : 1.7);
  for(let i=fleet.length;i<count;i++){
    const leader=i===0 && w.leader;
    const type=leader || w.main;
    const pos=entry(w.formation,i,count,side);
    // 从前排抽出一架带队点名。另一岸的灯船或网蛛继续守自己的航道。
    const spotter=w.lock && i===(rank ? 3 : w.leader ? 1 : 0);
    const def=STAGE2_ENEMIES[type];
    // 船工拆掉拦截者后，对岸的后续编队只能从半边河道进场。
    const x=spotter ? 450-side*175 : leader ? 450+side*(moths?325:140) : openBank ? 450-openBank*(50+(pos.x-120)*.43) : pos.x;
    const enemy=g.spawn(spotter ? {...def,ai:undefined} : def,x,leader&&escort?40:pos.y,e=>{
      e.data.contentRole='normal';e.data.enemyType=type;
      e.data.tide=tide;
      e.data.crossFlight=w.formation==='cross';
      e.data.openBank=openBank;
      e.data.order=i;
      e.data.brood=moths;
      if(i && w.leader)e.data.leader=fleet[0];
    });
    fleet.push(enemy);
    if(spotter)g.fork(lockOn(g,enemy));
    // 灯阵斜穿远路，在两件补给之间收口。可以提前射开缺口，也可以绕过去。
    if(w.formation==='lantern'){
      const guardX=450+side*(i/(count-1)*114-57);
      enemy.run(enemy.moveTo(guardX,558-i*85,3.2,'linear'));
    }
    if(i===0 && escort) g.fork(intercept(g,escort,enemy));
    const gap=moths ? (leader ? .06 : i%2 ? .29 : .91) : leader ? .72 : pos.gap;
    if(i+1<count) yield* g.wait(gap);
  }
  if(w.formation==='lantern'){
    yield* lanternRun(g,side);
    return;
  }
  const limit=w.formation==='shoal' ? 4.2 : 5.2;
  yield* g.until(()=>fleet.every(n=>n.dead) || g.t>=start+limit,limit);
}

export const STAGE2:StageDef={
  index:2,title:'第二幕 · 灯河还名',subtitle:'THE RIVER OF RETURNED NAMES',name:'灯河还名',bg:'stage2',music:'stage2',
  content:{baselineBodies:380,normalBodies:STAGE2_ENCOUNTERS.reduce((sum,w)=>sum+w.bodies,0),
    baselineTypes:4,enemyTypes:Object.keys(STAGE2_ENEMIES),encounters:STAGE2_ENCOUNTERS.length,chapters},
  *script(g:G):Co {
    let mood:Mood='calm';
    g.mood(mood);
    if(!g.seekingCheckpoint){g.card(this.title,this.subtitle);yield* g.wait(2.3);}
    let index=0;
    const route:Passage={side:-1,path:g.chapterPath.lane??'open',start:0,time:0,hover:0,held:0,picked:0};
    for(let c=0;c<river.length;c++){
      const pace=[80,112,90,122][c];
      g.bg(0,[.15,.52,.85,.25][c],3);
      g.bg(1,[.08,.5,.9,.62][c],3);
      g.bg(2,.24+.17*g.rescued,3);
      g.scrollSpeed(pace,2);
      if(!g.seekingCheckpoint){
        if(c>0) g.card(`灯河 · ${chapters[c]}`,`CHAPTER ${c+1}`);
        // 末段一入水道，青璃就要报近道和潮头。
        if(c<3) g.caption('老盾',['听见橹声了。左岸还有一船人。','那批电池早就空了。谁还在给天城供电？','原契就藏在塔里。看，塔下有船在求救！'][c],3.5);
      }
      let escort:Escort|undefined;
      let bank=c%2 ? 1 : -1;
      for(let i=0;i<river[c].length;i++,index++){
        if(!g.checkpoint(waveCheckpoint(index*2)) && !g.checkpoint(waveCheckpoint(index*2+1)))continue;
        const w=river[c][i], next:Mood=peaks[c][i]==='#' ? 'full' : 'calm';
        if(next==='full' && mood==='calm') g.sfx('warning',{vol:.5});
        g.mood(mood=next);
        // 救援发生在本段第 4 场。练后面的波次时只重建仍在场的船，不重发奖励。
        const saved=g.chapterPath.escort;
        if(i>=4 && saved?.stretch===c){
          bank=saved.side;
          if(c===2) route.side=bank;
          if(!escort && (i===4 || 'haul' in w && w.haul!=='out')){
            const boat=spawnBoat(g,i===4 ? 450+bank*182 : 450,i===4 ? 745 : 585);
            boat.mirror=bank>0;
            boat.data.lampBearer=c===2;
            Object.assign(boat.data,{cue:"castOff",savedAt:g.t-2,savedX:boat.x,savedY:boat.y});
            escort={boat,side:bank};
          }
        }
        if('mission' in w){
          g.scrollSpeed(32,1);
          yield* retreat(g,.65);
          escort=yield* rescue(g,w.mission);
          g.chapterPath.escort=escort ? {stretch:c,side:escort.side} : undefined;
          if(escort){
            bank=escort.side;
            g.bg(2,.24+.17*g.rescued,1.5);
          }
          g.scrollSpeed(pace,1.5);
          continue;
        }
        if(c===3 && i===7){
          g.bg(0,.05,2);g.bg(3,.9,2);g.scrollSpeed(38,2);
        }
        const openBank=saved?.stretch===c ? saved.side : undefined;
        if('haul' in w) yield* haul(g,w,escort);
        else if('fork' in w){
          // 成长选项已经领过时也给选岸留白，封住的飞蛾不会在选路时补射。
          if(w.fork==='mouth') yield* retreat(g,.22);
          yield* passage(g,w,route,openBank);
        }
        else if('chase' in w) yield* chase(g,w,escort);
        else yield* riverEncounter(g,w,i%2 ? -bank : bank,i===4 ? escort : undefined,i===5 ? openBank : undefined);
        if(i===5 && !('haul' in w)) escort=undefined;
        if(i===4 && c<3){g.mood(mood='calm');yield* g.growthChoice(c+1);}
        const behind=g.player.power<Math.min(8,c+6);
        if(i===1 || i===4 || i===6) g.drop(behind?'p':'medal',450+(i%3-1)*180,240);
        if(i===5) g.drop(behind?'weapon':g.player.ink<.5?'ink':'medal',450,260);
      }
      if(!g.seekingCheckpoint){
        g.mood(mood='calm');
        if(c!==3) yield* g.waitClear(3);
        yield* retreat(g,.65);
      }
      if(c===2 && g.checkpoint('PAGODA')){
        if(route.seals!==undefined)g.chapterPath.riverSeals=route.seals;
        yield* g.boss(Pagoda,450,-180,{warning:false,music:false,startPhase:g.testBossPhase('PAGODA')});
        g.drop('1up',450,380);
        yield* g.milestone('宝塔断链 · 取回原契');
      } else if(!g.seekingCheckpoint) yield* g.milestone(`灯河 · ${chapters[c]}回墨`);
    }
    if(g.checkpoint('MIRAGE')) yield* g.boss(Mirage,450,-240,{warning:false,music:false,startPhase:g.testBossPhase('MIRAGE')});
    g.bg(1,0,4);
    // 水面上只驶回亲手解缆的船，按救援数排成一列。
    const home=Array.from({length:g.rescued},(_,i)=>{
      const x=450+(i-(g.rescued-1)/2)*202;
      const boat=spawnBoat(g,x,940+Math.abs(x-450)*.36);
      boat.scaleX=boat.scaleY=.85;boat.glow=2;boat.alpha=0;
      if(i+1===g.chapterPath.riverLamp){
        boat.data.lampBearer=true;
        boat.data.cue='home';
      }
      g.fork(boat.tween('alpha',1,.5));
      g.fork(boat.moveBy(0,-510,3.5));
      return boat;
    });
    g.caption('掌门',g.rescued===4 ? '小满，我又能署名了。四艘灯舟都回来了。'
      : g.rescued ? `小满，我又能署名了。已有 ${g.rescued} 艘灯舟回家了。` : '小满，我又能署名了。灯舟还在岸边等。',3.5);
    yield* g.wait(2.9);
    for(const boat of home) g.fork(boat.tween('alpha',0,.6));
    yield* g.wait(.6);
    for(const boat of home) g.remove(boat);
  },
};
