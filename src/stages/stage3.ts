import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import type { StageDef } from './types';
import { Drum,Hornet,Kite,Lancer,Wingfort } from './stage3_enemies';
import {
  chargePillar,LightningPillar,Balance,CloudSail,CloudSpider,JadeShuttle,Lawblade,MagnetRing,Sunwheel,
  SwordCrane,ThunderRay,WhaleCalf,
} from './stage3_extra';
import { waveCheckpoint } from './checkpoints';
import { Kun,Peng } from './stage3_boss';
import { Leigong } from './stage3_leigong';

const CHAPTERS=['上天阶','雷公审判','鲲吞天','鹏断律'];
type Wave = [number, 'arch' | 'flanks' | 'storm', EnemyDef, EnemyDef, EnemyDef];

// 一名领队加两翼。雷阵领队停在雷柱上方，玩家有时间把雷引向它。
const clouds: Wave[][] = [
  [
    [9,'arch',Drum,Hornet,Hornet], [8,'flanks',CloudSail,Lancer,Hornet],
    [8,'arch',Kite,SwordCrane,Lancer], [9,'arch',Wingfort,Hornet,Hornet],
    [8,'flanks',CloudSail,SwordCrane,Hornet], [8,'storm',WhaleCalf,Hornet,Hornet],
  ],
  [
    [9,'flanks',ThunderRay,Hornet,Lancer], [8,'arch',MagnetRing,SwordCrane,Hornet],
    [8,'storm',Drum,Hornet,SwordCrane], [9,'flanks',CloudSpider,Lancer,Hornet],
    [8,'arch',ThunderRay,Hornet,JadeShuttle], [8,'storm',Wingfort,Hornet,Hornet],
  ],
  [
    [9,'arch',WhaleCalf,JadeShuttle,Hornet], [8,'flanks',CloudSpider,Hornet,SwordCrane],
    [8,'arch',CloudSail,Lancer,JadeShuttle], [9,'storm',WhaleCalf,Hornet,JadeShuttle],
    [8,'flanks',MagnetRing,Hornet,Lawblade], [8,'arch',Wingfort,JadeShuttle,Hornet],
  ],
  [
    [9,'flanks',Sunwheel,Lawblade,Hornet], [8,'arch',Balance,SwordCrane,Lancer],
    [8,'flanks',ThunderRay,JadeShuttle,Hornet], [9,'arch',Sunwheel,Hornet,Lawblade],
    [8,'storm',Balance,Hornet,Lancer], [8,'flanks',Drum,Lawblade,JadeShuttle],
  ],
];
export const STAGE3_ENCOUNTERS=clouds.flatMap((waves,chapter) =>
  waves.map(([bodies,formation,leader,left,right]) => ({chapter,bodies,formation,leader,left,right})));
const enemyTypes=[...new Set(STAGE3_ENCOUNTERS.flatMap(w=>[w.leader.name!,w.left.name!,w.right.name!]))];

function* lureLightning(g:G,leader:Enemy,x:number):Co {
  const pillar=g.spawn(LightningPillar,x,615,e=>{
    e.data.contentRole='prop';e.data.decorative=true;
    e.data.linkTo=leader.id;
    e.glow=1;
  });
  g.caption('墨鸢','飞到青色竖线上引雷，变红就往旁边躲！',6);
  const struck = yield* chargePillar(pillar,g,6,1.65);
  g.remove(pillar);
  if(!struck){
    g.caption('墨鸢',pillar.data.weakWeapon==='red' ? '没撤出红线。下次横移，等雷落下再回来。' : '雷柱熄灭了，继续向前！',2);
    return;
  }
  for(const n of g.liveEnemies()){
    if(!n.dead && n.data.contentRole==='normal' && Math.abs(n.x-x)<160 && n.y>0) {
      g.fx.burst(n.x,n.y,14,110,[.2,1.8,2]);
      g.damage(n,240,n.x,n.y,false,'ink');
    }
  }
  g.clearBullets(true);
  g.drop('ink',x,615);
  g.recordRescue();
  g.caption('墨鸢',`蓄雷 ${g.rescued}/5。再遇强敌，这道雷就能帮你破甲。`,2.5);
}

function* encounter(g:G,index:number):Co {
  const {bodies,formation,leader,left,right,chapter}=STAGE3_ENCOUNTERS[index];
  const n=Math.round(bodies*g.difficulty.quantity);
  const start=g.t;
  const storm=formation==='storm';
  const center=storm ? ((index+chapter)%2 ? 650 : 250) : 450;
  for(let j=0;j<n;j++){
    const wing=j%2 ? -1 : 1;
    const offset=formation==='flanks' ? 280-Math.floor((j-1)/2)%3*60 : 85+Math.floor((j-1)/2)%5*56;
    let x=450+wing*offset;
    if(storm) x=(center<450 ? 490 : 110)+(j%4)*100;
    if(j===0) x=center;
    const type=j===0 ? leader : wing<0 ? left : right;
    const e=g.spawn(type,x,-45,e=>{
      e.data.contentRole='normal';
      e.data.encounter=index;
      e.data.oldX=g.player.x;
    });
    if(storm && j===0) g.fork(lureLightning(g,e,center));
    if(j+1<n) yield* g.wait(formation==='arch' ? .38 : .46);
  }
  yield* g.until(()=>g.t>=start+(storm ? 10 : 9) ||
    (!storm && !g.liveEnemies().some(e=>e.data.contentRole==='normal')),10);
}

export const STAGE3:StageDef={
  index:3,title:'第三关 · 云垣断律',subtitle:'REVOKE THE LAW OF HEAVEN',name:'云垣断律',bg:'stage3',music:'stage3',
  content:{baselineBodies:100,normalBodies:STAGE3_ENCOUNTERS.reduce((sum,w)=>sum+w.bodies,0),
    baselineTypes:5,enemyTypes,encounters:STAGE3_ENCOUNTERS.length,chapters:CHAPTERS},
  *script(g:G):Co {
    if(!g.seekingCheckpoint){g.card(this.title,this.subtitle);yield* g.wait(3);}
    let index=0;
    for(let c=0;c<clouds.length;c++){
      g.bg(0,c/3,5);g.bg(2,c/3,8);g.bg(4,1+c*.2,4);
      if(!g.seekingCheckpoint){
        g.caption('',CHAPTERS[c],2);
        g.caption('朱雀',['听见鼓声了吗？鼓一响，两翼就会齐射。','雷公守着原签，把雷引回他的鼓上。','听，云下面还有人。他们在敲城墙。','上城下城都在等我们停下这架天秤。'][c],3);
      }
      for(let i=0;i<clouds[c].length;i++,index++){
        if(!g.checkpoint(waveCheckpoint(index*2)) && !g.checkpoint(waveCheckpoint(index*2+1))) continue;
        yield* encounter(g,index);
        if(i===2 && c<3) yield* g.growthChoice(c+1);
      }
      if(!g.seekingCheckpoint) yield* g.waitClear(8);
      if(c===1 && g.checkpoint('LEIGONG')){
        yield* g.boss(Leigong,450,-180,{warning:false,music:false,startPhase:g.testBossPhase('LEIGONG')});
      }
      if(!g.seekingCheckpoint) yield* g.milestone(CHAPTERS[c]);
    }
    if(g.checkpoint('KUN')){
      g.caption('衡天','下城若存，天城将坠。',3);
      yield* g.boss(Kun,450,-420,{subtitle:'衡天 · 北冥负城',transition:true,startPhase:g.testBossPhase('KUN')});
    }
    if(g.checkpoint('PENG')) yield* g.boss(Peng,450,250,{warning:false,startPhase:g.testBossPhase('PENG')});
    g.bg(0,0,4);g.bg(3,0,4);g.bg(4,.6,4);
    g.caption('朱雀',g.rescued===5 ? '五道雷点亮了下城。看，家家都在亮灯。'
      : g.rescued ? `${g.rescued} 道雷送到了下城。还有街巷在等天亮。` : '风停了。我们回下城，挨家挨户点灯。',3);
    // 下城的五座雷柱逐一点亮，错过的雷柱保持暗色。
    const lights=Array.from({length:5},(_,i)=>g.spawn(LightningPillar,150+150*i,600+Math.abs(i-2)*52,n=>{
      n.data.contentRole='prop';n.data.decorative=true;n.alpha=.38;n.glow=0;
    }));
    for(let i=0;i<lights.length;i++){
      const light=lights[i];
      if(i<g.rescued){
        light.tint=[1.9,1.4,.55];light.alpha=1;light.glow=2.8;
        g.fx.burst(light.x,light.y-32,18,100,[1.9,1.25,.45]);
        g.fx.charge(light.x,light.y-32,60,.7,[1.9,1.25,.45]);
      }
      yield* g.wait(.3);
    }
    yield* g.wait(.95);
    for(const light of lights) g.fork(light.tween('alpha',0,.55));
    yield* g.wait(.55);
    for(const light of lights) g.remove(light);
  },
};

/** 独立第四章尚未重写；测试菜单复用现有鲲鹏终战，正式关卡注册不变。 */
export const FINAL_TEST_STAGE: StageDef = { ...STAGE3, index:4, name:'鲲鹏终战',
 *script(g:G){
  g.bg(0,1);g.bg(2,1);g.bg(4,1.6);
  if(g.checkpoint('KUN'))yield* g.boss(Kun,450,-420,{transition:true,startPhase:g.testBossPhase('KUN')});
  if(g.checkpoint('PENG'))yield* g.boss(Peng,450,250,{warning:false,startPhase:g.testBossPhase('PENG')});
 }
};
