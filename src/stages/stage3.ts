import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import type { StageDef } from './types';
import { Drum,Hornet,Kite,Lancer,Wingfort } from './stage3_enemies';
import {
  Balance,CloudSail,CloudSpider,JadeShuttle,Lawblade,MagnetRing,Sunwheel,
  SwordCrane,ThunderRay,WhaleCalf,channel,skyGuard,type GuardPass,
} from './stage3_extra';
import { waveCheckpoint } from './checkpoints';
import { retreat } from './retreat';
import { Kun } from './stage3_boss';
import { Peng } from './boss-peng';
import { Leigong } from './stage3_leigong';
import { stormEncounter, type Storm } from './stage3_storm';
import { cloudWeb, type WebPass } from './stage3_web';
import { returnBolt } from './stage3_volley';

const CHAPTERS=['上天阶','雷公审判','鲲吞天','鹏断律'];
type Flight='pair'|'stairs'|'vanguard'|'pincer'|'scales';
interface Group {
  bodies:number;
  formation:Flight|WebPass|GuardPass|'pitch'|'bank';
  leader:EnemyDef;
  wings:[EnemyDef,EnemyDef];
}
interface Trial {
  bodies:number;
  storm:Storm;
  guards:EnemyDef[];
}

function wing(bodies:number,formation:Group['formation'],leader:EnemyDef,left:EnemyDef,right=left):Group{
  return {bodies,formation,leader,wings:[left,right]};
}
function trial(storm:Storm,...guards:EnemyDef[]):Trial{
  return {bodies:guards.length,storm,guards};
}

// 左右夹击、斜列及重舰穿插。雷阵守卫与实景雷柱一一对应，不随难度增减。
const clouds:(Group|Trial)[][]=[
  [
    wing(5,'pair',Drum,Hornet), wing(6,'stairs',CloudSail,Lancer,Hornet),
    wing(5,'pincer',Kite,SwordCrane,Lancer), wing(7,'vanguard',Wingfort,Hornet),
    wing(5,'stairs',CloudSail,SwordCrane,Hornet), trial('single',WhaleCalf),
  ],
  [
    wing(6,'pair',ThunderRay,Hornet,Lancer), wing(7,'pincer',MagnetRing,SwordCrane,Hornet),
    trial('fork',Drum,MagnetRing), wing(5,'pitch',CloudSpider,Lancer,Hornet),
    wing(7,'bank',ThunderRay,Hornet,JadeShuttle), trial('link',Wingfort,Wingfort),
  ],
  [
    wing(6,'wake',WhaleCalf,JadeShuttle,Hornet), wing(8,'web',CloudSpider,Hornet,SwordCrane),
    wing(5,'sail',CloudSail,Lancer,JadeShuttle), trial('relay',WhaleCalf,WhaleCalf),
    wing(7,'coil',MagnetRing,Hornet,Lawblade), wing(5,'gate',Wingfort,JadeShuttle,Hornet),
  ],
  [
    wing(6,'sunrise',Sunwheel,Lawblade,Hornet), wing(5,'scales',Balance,SwordCrane,Lancer),
    wing(7,'ray',ThunderRay,JadeShuttle,Hornet), wing(6,'sunset',Sunwheel,Hornet,Lawblade),
    trial('seal',Balance), wing(3,'drum',Drum,Lawblade,JadeShuttle),
  ],
];
export const STAGE3_ENCOUNTERS=clouds.flatMap((waves,chapter)=>waves.map(w=>({...w,chapter})));
const enemyTypes=[...new Set(STAGE3_ENCOUNTERS.flatMap(w=>
  ('storm' in w ? w.guards : [w.leader,...w.wings]).map(enemy=>enemy.name!)))];

function position(formation:Flight,i:number,count:number,side:number){
  const flank=i%2 ? -side : side;
  const rank=Math.floor((i-1)/2);
  switch(formation){
    // 两架剑鹤先压外侧，第二排枪骑稍后才锁定躲过双光的落点。
    case 'scales':return {x:450+flank*(305-rank*95),gap:i%2 ? .08 : 1.45};
    // 成对俯冲时中路保持通畅；合围则从外圈向内收。
    case 'pair':return {x:450+flank*(145+rank%3*68),gap:i%2 ? .09 : .85};
    case 'pincer':return {x:450+flank*(300-rank%4*65),gap:.48};
    case 'stairs':return {x:450+side*(310-(i-1)/Math.max(1,count-2)*620),gap:.44};
    case 'vanguard':return {x:450+flank*(245-rank%2*55),gap:i%2 ? .22 : 1.05};
  }
}

export function* skyEncounter(g:G,w:Group,index:number):Co {
  const count=Math.round(w.bodies*g.difficulty.quantity);
  if(w.formation==='pitch'||w.formation==='bank'){
    yield* returnBolt(g,w.formation==='bank',count,w.leader,w.wings,index);
    return;
  }
  if(w.formation==='wake'||w.formation==='web'||w.formation==='sail'){
    yield* cloudWeb(g,w.formation,count,w.leader,w.wings,index);
    return;
  }
  if(w.formation==='coil'||w.formation==='gate'||w.formation==='sunrise'||
      w.formation==='sunset'||w.formation==='ray'||w.formation==='drum'){
    yield* skyGuard(g,w.formation,count,w.leader,w.wings,index);
    return;
  }
  const side=index%2 ? -1 : 1;
  if(g.bulletCount()>14) yield* g.until(()=>g.bulletCount()<12,1.3);
  const start=g.t;
  const formation:Enemy[]=[];
  for(let i=0;i<count;i++){
    const first=i===0;
    const rank=w.formation==='scales' ? Math.floor((i-1)/2) : i-1;
    const type=first ? w.leader : w.wings[rank%2];
    const pos=first
      ? {x:w.formation==='stairs'?450-side*185:450,gap:w.formation==='pair' ? .26 : w.formation==='vanguard' ? .72 : .46}
      : position(w.formation,i,count,side);
    const n=g.spawn(type,pos.x,-45,e=>{
      e.data.contentRole='normal';
      e.data.encounter=index;e.data.formation=w.formation;
      e.data.oldX=g.player.x;
      if(!first && w.leader===Drum)e.data.drum=formation[0];
      if(!first && w.formation==='stairs')e.data.sail=formation[0];
    });
    if(type===ThunderRay){
      n.data.weakWeapon='blue';
      n.data.cue='lockOn';
      g.fork(channel(g,n,'ray'));
    }
    formation.push(n);
    if(i+1<count)yield* g.wait(pos.gap);
  }
  const span=w.formation==='vanguard'||w.formation==='scales'?7.5:w.formation==='pair'?5.2:6.2;
  yield* g.until(()=>formation.every(n=>n.dead)||g.t>=start+span,span);
}

export const STAGE3:StageDef={
  index:3,title:'第三幕 · 云垣断律',subtitle:'REVOKE THE LAW OF HEAVEN',name:'云垣断律',bg:'stage3',music:'stage3',
  content:{baselineBodies:100,normalBodies:STAGE3_ENCOUNTERS.reduce((sum,w)=>sum+w.bodies,0),
    baselineTypes:5,enemyTypes,encounters:STAGE3_ENCOUNTERS.length,chapters:CHAPTERS},
  *script(g:G):Co {
    if(!g.seekingCheckpoint){g.card(this.title,this.subtitle);yield* g.wait(2.4);}
    let index=0;
    for(let c=0;c<clouds.length;c++){
      const speed=[.95,1.38,1.08,1.58][c];
      g.bg(0,[.23,.78,.46,.95][c],4);
      g.bg(1,[.34,.7,.42,.85][c],4);
      g.bg(2,c/3,6);g.bg(4,speed,3);
      g.scrollSpeed(80+30*c,3);
      if(!g.seekingCheckpoint){
        g.caption('',CHAPTERS[c],2);
        g.caption('朱雀',['先打掉中间的鼓，两翼就没法齐射了。','把雷引回下城，街上的灯就能亮。','跟着绿箭头穿网！打掉领队，缺口就会变宽。','最后一条街，灯都灭了。'][c],3);
      }
      for(let i=0;i<clouds[c].length;i++,index++){
        if(!g.checkpoint(waveCheckpoint(index*2)) && !g.checkpoint(waveCheckpoint(index*2+1)))continue;
        const w=clouds[c][i];
        if('storm' in w){
          g.bg(4,.5,.7);
          yield* retreat(g,.45);
          yield* stormEncounter(g,w.storm,w.guards,index);
          g.bg(4,speed,1);
        }else{
          yield* skyEncounter(g,w,index);
        }
        if(i===2 && c<3){
          yield* retreat(g,.45);
          yield* g.growthChoice(c+1);
        }
      }
      if(!g.seekingCheckpoint)yield* retreat(g,.45);
      if(c===1 && g.checkpoint('LEIGONG')){
        yield* g.boss(Leigong,450,-180,{warning:false,music:false,startPhase:g.testBossPhase('LEIGONG')});
      }
      if(!g.seekingCheckpoint)yield* g.milestone(CHAPTERS[c]);
    }
    g.bg(5,g.rescued,.65);
    if(g.checkpoint('KUN')){
      g.caption('衡天','下城若存，天城将坠。',3);
      yield* g.boss(Kun,450,-420,{subtitle:'衡天 · 北冥负城',transition:true,startPhase:g.testBossPhase('KUN')});
    }
    if(g.checkpoint('PENG')) yield* g.boss(Peng,450,250,{warning:false,startPhase:g.testBossPhase('PENG')});
    g.bg(0,0,4);g.bg(3,0,4);g.bg(4,.6,4);
    g.caption('朱雀',g.rescued===5 ? '五道雷点亮了下城。看，家家都在亮灯。'
      : g.rescued ? `${g.rescued} 道雷送到了下城。还有街巷在等天亮。` : '风停了。我们回下城，挨家挨户点灯。',3);
    yield* g.wait(3);
  },
};

/** 独立第四章尚未重写；测试菜单复用现有鲲鹏终战，正式关卡注册不变。 */
export const FINAL_TEST_STAGE: StageDef = { ...STAGE3, index:4, name:'鲲鹏终战',
 *script(g:G){
  g.bg(0,1);g.bg(2,1);g.bg(4,1.6);g.bg(5,g.rescued);
  if(g.checkpoint('KUN'))yield* g.boss(Kun,450,-420,{transition:true,startPhase:g.testBossPhase('KUN')});
  if(g.checkpoint('PENG'))yield* g.boss(Peng,450,250,{warning:false,startPhase:g.testBossPhase('PENG')});
 }
};
