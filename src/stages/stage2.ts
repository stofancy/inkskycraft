import type { Co, G } from '../game/api';
import type { StageDef } from './types';
import { STAGE2_ENEMIES } from './stage2_enemies';
import { waveCheckpoint } from './checkpoints';
import { cutMooring, Mirage, Pagoda, Rescue } from './stage2_boss';

const chapters = ['渡灯', '拆税舟', '宝塔记忆', '蜃还名'];
type Kind = keyof typeof STAGE2_ENEMIES;
type Wave = [number, 'bank' | 'wings' | 'wedge' | 'rescue', Kind, Kind?];

// 每章选一支主队，重甲、激光与清弹舟只占少量护卫位。救舟时让出半条河。
const river: Wave[][] = [
  [
    [21,'bank','paperray'], [25,'wings','rotor','lantern'], [24,'wedge','paperray','taxcrab'],
    [16,'rescue','rotor'], [24,'wings','paperray','rotor'], [28,'bank','rotor','taxcrab'],
    [24,'wedge','paperray','lantern'], [28,'wings','rotor','lampboat'],
  ],
  [
    [21,'wings','belleel','junk'], [25,'bank','paperray','netspider'], [24,'wedge','rotor','lampboat'],
    [16,'rescue','paperray'], [24,'bank','belleel','netspider'], [28,'wedge','paperray','junk'],
    [24,'wings','rotor','taxcrab'], [28,'bank','belleel','lampboat'],
  ],
  [
    [21,'wedge','moth','mirrorfish'], [25,'bank','rotor','umbrellaguest'], [24,'wings','moth','netspider'],
    [16,'rescue','belleel'], [24,'wedge','paperray','umbrellaguest'], [28,'wings','moth','mirrorfish'],
    [24,'bank','belleel','netspider'], [28,'wedge','rotor','mirrorfish'],
  ],
  [
    [21,'wings','paperray','tideshuttle'], [25,'wedge','belleel','lampboat'], [24,'bank','moth','tideshuttle'],
    [16,'rescue','paperray'], [24,'wings','rotor','mirrorfish'], [28,'wedge','belleel','taxcrab'],
    [24,'bank','paperray','tideshuttle'], [28,'wings','moth','lampboat'],
  ],
];
export const STAGE2_ENCOUNTERS = river.flatMap((waves,c) =>
  waves.map(([bodies,formation,main,escort]) => ({chapter: chapters[c], bodies, formation, main, escort})));

function* rescue(g:G, leftBank:boolean):Co {
  const x = leftBank ? 110 : 790, post = leftBank ? 435 : 465, y = 680;
  const boat = g.spawn(Rescue,x,y,e => { e.data.contentRole='prop';e.data.decorative=true; });
  const cut = yield* cutMooring(g,boat,post,7);
  if (cut !== undefined && g.player.alive && !boat.dead) {
    g.fx.burst(cut,y,28,190,[1.7,1.1,0.4]);
    g.fx.shockwave(x,y,360,3,0.6);
    g.sfx('counter_success');
    g.clearBullets(true);
    g.drop('medal',x,y);
    g.recordRescue();
    g.caption('老盾',`救出 ${g.rescued}/4 艘灯舟。船工会回来帮你破阵！`,2.6);
    boat.vy=315;
  } else {
    g.caption('老盾','缆绳还在，船家只好退回岸边。',2.4);
    boat.vx=leftBank ? -125 : 125;
  }
  yield* g.wait(2);
  if (!boat.dead) g.remove(boat);
}

function* encounter(g:G,index:number,leftBank:boolean):Co {
  const {bodies,formation,main,escort} = STAGE2_ENCOUNTERS[index];
  const n = Math.round(bodies*g.difficulty.quantity);
  const start = g.t;
  if (formation==='rescue') {
    g.fork(rescue(g,leftBank));
    yield* g.wait(2);
  }
  for (let j=0;j<n;j++) {
    const type = escort && j%6===2 ? escort : main;
    let x = 155+(j%6)*118, y=-65;
    if (formation==='wings') x = j%2 ? 745-Math.floor(j/2)%4*66 : 155+Math.floor(j/2)%4*66;
    if (formation==='rescue') x = (leftBank ? 530 : 110)+(j%4)*84;
    if (formation==='wedge') { x=120+(j%7)*110; y-=Math.abs(3-j%7)*38; }
    g.spawn(STAGE2_ENEMIES[type],x,y,e=>{
      e.data.contentRole='normal';
      e.data.enemyType=type;
      e.data.entryX=x;
      e.data.flank=x<450 ? 1 : -1;
      e.data.amp=formation==='wings' ? 125 : 65;
      e.data.oldX=g.player.x;
    });
    if(j+1<n) yield* g.wait(formation==='rescue' ? .31 : .24);
  }
  const saving = formation==='rescue';
  yield* g.until(()=>g.t>=start+(saving ? 9 : 7) ||
    (!saving && !g.liveEnemies().some(e=>e.data.contentRole==='normal')),9);
}

export const STAGE2:StageDef={
  index:2,title:'第二幕 · 灯河还名',subtitle:'THE RIVER OF RETURNED NAMES',name:'灯河还名',bg:'stage2',music:'stage2',
  content:{baselineBodies:380,normalBodies:STAGE2_ENCOUNTERS.reduce((sum,w)=>sum+w.bodies,0),
    baselineTypes:4,enemyTypes:Object.keys(STAGE2_ENEMIES),encounters:STAGE2_ENCOUNTERS.length,chapters},
  *script(g:G):Co {
    if(!g.seekingCheckpoint){g.card(this.title,this.subtitle);yield* g.wait(3);}
    let index=0;
    for(let c=0;c<river.length;c++){
      g.bg(0,0.25+c*0.2,4);g.bg(1,c*0.22,4);g.bg(2,0.18+c*0.05,4);g.scrollSpeed(65+c*5,3);
      if(!g.seekingCheckpoint){
        g.card(`灯河 · ${chapters[c]}`,`CHAPTER ${c+1}`);
        g.caption('老盾',['看见河里的灯了吗？一盏灯，就是一家人。','税舟把船拴在河心，靠人命点灯。','塔里藏着当年渡河的契书。','把最后一船人送出雾去。'][c],3);
      }
      for(let i=0;i<river[c].length;i++,index++){
        // 每对旧波次都可直达合并后的遭遇，保留测试菜单与旧链接。
        if(!g.checkpoint(waveCheckpoint(index*2)) && !g.checkpoint(waveCheckpoint(index*2+1))) continue;
        yield* encounter(g,index,c%2===0);
        if(i===2 && c<3) yield* g.growthChoice(c+1);
        if(i===1 || i===4 || i===6) g.drop('p',240+(i%3)*180,210);
        if(i===3) g.drop('weapon',450,210);
      }
      if(!g.seekingCheckpoint) yield* g.waitClear(7);
      if(c===2 && g.checkpoint('PAGODA')){
        g.caption('老盾','拆掉锁链，原契才可读。',2.5);
        yield* g.boss(Pagoda,450,-180,{warning:false,music:false,startPhase:g.testBossPhase('PAGODA')});
        g.drop('1up',450,380);
        yield* g.milestone('宝塔断链 · 航图归还');
      } else if(!g.seekingCheckpoint) yield* g.milestone(`灯河 · ${chapters[c]}回墨`);
    }
    if(g.checkpoint('MIRAGE')) yield* g.boss(Mirage,450,-240,{subtitle:'藏灯 · 闭壳藏人',startPhase:g.testBossPhase('MIRAGE')});
    g.bg(1,0,4);
    // 水面上只驶回亲手解缆的船，按救援数排成一列。
    const home=Array.from({length:g.rescued},(_,i)=>{
      const x=450+(i-(g.rescued-1)/2)*202;
      const boat=g.spawn(Rescue,x,940+Math.abs(x-450)*.36,n=>{
        n.data.contentRole='prop';n.data.decorative=true;
        n.scaleX=n.scaleY=.85;n.glow=2;n.alpha=0;
      });
      g.fork(boat.tween('alpha',1,.5));
      g.fork(boat.moveBy(0,-510,3.5));
      return boat;
    });
    g.caption('藏灯',g.rescued===4 ? '四艘灯舟都回来了。今夜，整条河都亮了。'
      : g.rescued ? `${g.rescued} 艘灯舟带着名字回乡了。岸上还有人在等。` : '姓名珠到岸了。回去接那些没能脱缆的人吧。',3.5);
    yield* g.wait(2.9);
    for(const boat of home) g.fork(boat.tween('alpha',0,.6));
    yield* g.wait(.6);
    for(const boat of home) g.remove(boat);
  },
};
