import type { Co, G } from '../game/api';
import type { EnemyDef } from '../game/enemy';
import type { StageDef } from './types';
import { STAGE2_ENEMIES } from './stage2_enemies';
import { waveCheckpoint } from './checkpoints';
import { Mirage, Pagoda } from './stage2_boss';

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

const Rescue: EnemyDef = {sprite:'s2_rescueboat',hp:1,invulnerable:true,noCollide:true};
const Mooring: EnemyDef = {sprite:'s2_node',hp:1,invulnerable:true,noCollide:true};

// 求笔画与水平缆绳的交点。保留本笔引用，以包含松键当帧追加的最后一段。
function cutAt(pts: readonly number[], left: number, right: number, y: number) {
  if (pts.length < 8) return;
  for (let i=2; i<pts.length; i+=2) {
    const from = pts[i-1], to = pts[i+1];
    if ((from < y) === (to < y)) continue;
    const x = pts[i-2] + (pts[i]-pts[i-2]) * (y-from) / (to-from);
    if (x >= left && x <= right) return x;
  }
}

function* rescue(g:G, leftBank:boolean):Co {
  const x = leftBank ? 110 : 790, post = leftBank ? 435 : 465, y = 680;
  const boat = g.spawn(Rescue,x,y,e => { e.data.contentRole='prop'; });
  const anchor = g.spawn(Mooring,post,y,e => {
    e.data.contentRole='prop';
    e.data.weakLabel='断缆';
    e.data.linkTo=boat.id;
    e.data.cue='rope';
    e.data.boatX=x;
    e.glow=1;
  });
  g.player.ink = Math.max(g.player.ink,0.75);
  g.fx.charge((x+post)/2,y,55,1.6,[1.4,.5,2]);
  g.caption('老盾','船被拴住了！划过紫色缆绳，松手放船！',7);
  const end = g.t + 7;
  let seen = g.brush.released;
  let cut: number | undefined;
  while (g.t < end && !boat.dead && !anchor.dead) {
    if (!g.brush.active) anchor.data.weakWeapon=undefined;
    const released = seen !== g.brush.released;
    if (released || g.brush.active) {
      const stroke = released ? g.brush.released : g.brush.pts;
      seen = g.brush.released;
      const hit = cutAt(stroke,Math.min(x,post),Math.max(x,post),y);
      if (released) {
        if (hit !== undefined && g.player.alive) { cut = hit; break; }
        anchor.data.weakWeapon=undefined;
        g.caption('老盾','笔迹要穿过紫线，再试一次！',2);
      } else if (hit !== undefined && !anchor.data.weakWeapon) {
        anchor.data.weakWeapon='blue';
        g.fx.burst(hit,y,14,100,[0.3,1.7,2]);
        g.caption('老盾','划到了，松手放船！',3);
      }
    }
    yield;
  }
  g.remove(anchor);
  if (cut !== undefined && g.player.alive && !boat.dead) {
    g.fx.burst(cut,y,28,190,[1.7,1.1,0.4]);
    g.fx.shockwave(x,y,360,3,0.6);
    g.sfx('counter_success');
    g.clearBullets(true);
    g.drop('medal',x,y);
    g.caption('老盾','船脱缆了！收下船工送的勋章。',2.4);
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
    yield* g.wait(formation==='rescue' ? .31 : .24);
  }
  yield* g.until(()=>g.t>=start+(formation==='rescue' ? 9 : 7),9);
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
    g.bg(1,0,4);g.caption('藏灯','让他们自己选归处。',2.8);yield* g.wait(3);
  },
};
