import type { Enemy,EnemyDef } from '../game/enemy';
import { extractLoops, pointInPoly } from '../core/math';
import { PI } from './stage3_enemies';
import { LightningPillar } from './stage3_extra';
const Node:EnemyDef={sprite:'s3_node',hp:80,score:1000,noCollide:true,drops:'ink'};
const Eye:EnemyDef={sprite:'b_kun_eye',hp:140,score:2500,noCollide:true,drops:'ink'};
const Fin:EnemyDef={
  sprite:'b_kun_fin',hp:180,score:3000,noCollide:true,drops:'ink',
  bone:{rot:{amplitude:.095,period:2.8,ease:'inOutSine'}},
  deform:{sway:.04,breath:.016,speed:2.1,weight:[.15,1]},
};
function mark(n:Enemy,root:Enemy,weapon:string,label:string,phase:string){n.data.contentRole='part';n.data.weakWeapon=weapon;n.data.weakLabel=label;n.data.bodyPhase=phase;n.data.linkTo=root.id;}
export const Kun:EnemyDef={sprite:'b_kun_body',hp:1,armor:.85,score:60000,noCollide:true,boss:{name:'衡天 · 鲲',phases:4,music:'boss'},hits:[[0,250,65]],*ai(e,g){
 const start=e.data.startPhase??1;
 e.invulnerable=true;yield* e.moveTo(450,80,2);e.data.weakWeapon='blue';e.data.bodyPhase='负城';
    if(start <= 1){
 const eyes=[g.attach(e,Eye,[-205,335]),g.attach(e,Eye,[205,335])];eyes.forEach(n=>mark(n,e,'red','刃 · 独立眼裂','eye'));
 yield* g.phase(e,{hp:1000,time:32,name:'北冥负城 · 破眼改变吸口'},function*(){e.invulnerable=false;for(let k=0;;k++){const side=eyes[0].dead?-1:eyes[1].dead?1:k%2?1:-1;e.data.mouthSide=-side;if(eyes.every(n=>n.dead)){e.hp=0;return;}for(let i=0;i<2;i++)if(!eyes[i].dead)g.shoot(eyes[i].x,eyes[i].y,g.aim(eyes[i].x,eyes[i].y),170,{color:'cyan',shape:'rice'});g.fx.charge(450+e.data.mouthSide*160,440,65,1,[.2,1,1]);yield* g.wait(1);g.force({x:450+e.data.mouthSide*160,y:440,radius:540,strength:85,duration:1.4,mode:'attract'});g.laser(450+e.data.mouthSide*160,430,PI/2,{warn:1,duration:.4,width:10,color:'cyan'});yield* g.wait(1.4/g.difficulty.aggression);}});
 e.data.eyeBreaks=eyes.map(n=>n.dead);if(eyes.every(n=>n.dead))e.data.mouthSide=0;for(const n of eyes)if(!n.dead)g.remove(n);
    }
    if(start <= 2){
 const fins=[g.attach(e,Fin,[-245,370]),g.attach(e,Fin,[-245,370],{mirror:true})];fins.forEach(n=>mark(n,e,'blue','流 · 射鳍或引雷','fin'));
 yield* g.phase(e,{hp:1000,time:32,name:'引雷卸鳍 · 靠柱再撤离'},function*(){e.invulnerable=true;for(let k=0;;k++){if(fins.every(n=>n.dead)){e.hp=0;return;}const p=g.spawn(LightningPillar,k%2?205:695,520,n=>{n.data.contentRole='prop';n.data.linkTo=e.id;});g.caption('墨鸢','近柱引雷，离柱卸鳍。',2);for(const n of fins.filter(n=>!n.dead))g.shoot(n.x,n.y,PI/2,100,{color:'cyan',shape:'big'});const x=450+(e.data.mouthSide??0)*140;g.fx.charge(x,440,80,1,[.2,1,1]);yield* g.wait(1);g.force({x,y:440,radius:520,strength:95-fins.filter(n=>n.dead).length*20,duration:1.5,mode:'attract'});yield* g.wait(4/g.difficulty.aggression);if(!p.dead)g.remove(p);}});
 e.data.finBreaks=fins.filter(n=>n.dead).length;for(const n of fins)if(!n.dead)g.remove(n);
    }
    if(start <= 3){
 const sigs=[220,450,680].map(x=>g.attach(e,Node,[x-e.x,415]));const labels=['曜雀 · 先拆甲','青璃 · 先回墨','墨鸢 · 先压阵'];sigs.forEach((n,i)=>mark(n,e,'purple',labels[i],'revoke'));let first=-1;
 yield* g.phase(e,{hp:900,time:35,name:'三垣撤签 · 顺序决定资源'},function*(){e.invulnerable=true;const rewarded=new Set<number>();for(;;){for(let i=0;i<3;i++)if(sigs[i].dead&&!rewarded.has(i)){rewarded.add(i);if(first<0){first=i;e.data.firstNode=i;}if(i===0){e.data.armorBroken=true;g.drop('weapon',220,620);}if(i===1){g.player.ink=1;g.drop('ink',450,620);}if(i===2){e.data.suppressed=true;g.clearBullets(true);g.drop('ink',680,620);}g.caption(['曜雀','青璃','墨鸢'][i],['城骨护甲已卸。','共同供墨已经接通。','撤签阵路已经稳住。'][i],2);}if(rewarded.size===3){e.hp=0;return;}for(const n of sigs.filter(n=>!n.dead))g.shoot(n.x,n.y,PI/2,85,{color:'magenta',shape:'orb'});yield* g.wait(e.data.suppressed?3:2);}});for(const n of sigs)if(!n.dead)g.remove(n);
    }
 g.caption('朱雀','我撤回牺牲下城的旧誓。',2);g.clearBullets();const focus=yield* g.challenge({action:'focus',title:'吞天反誓',hint:'顶住吸口；失手后从两侧离开',duration:2.6});
 yield* g.phase(e,{hp:focus?650:900,time:28,name:focus?'反誓成功 · 口心开放':'反誓恢复 · 两侧出口'},function*(){e.invulnerable=false;e.data.weakWeapon='blue';e.data.bodyPhase='mouth';for(;;){const x=450+(e.data.mouthSide??0)*120;g.fx.charge(x,430,80,1,[.2,1,1]);yield* g.wait(1);g.force({x,y:430,radius:480,strength:(90-(e.data.finBreaks??0)*20)*(focus?.3:1),duration:1.5,mode:'attract'});if(!focus)g.laser(x,440,PI/2,{warn:1,duration:.4,width:e.data.finBreaks?8:15,color:'cyan'});g.fan(x,440,PI/2,3,.65,110,{color:'cyan',shape:'orb'});yield* g.wait(3/g.difficulty.aggression);}});
 // 三拍平滑化鲲为鹏演出合计 2.1 秒；阶段外停火，部件已撤。
 g.clearBullets();e.invulnerable=true;e.data.bodyPhase='transform';g.caption('衡天','城骨卸下，鹏翼承审。',2);
 g.fx.charge(e.x,400,200,.7,[.3,1,1]);g.fx.shake(.2);yield* g.wait(.7);
 g.fork(e.tween('scaleX',.65,.65,'inOutCubic'));g.fork(e.tween('scaleY',.6,.65,'inOutCubic'));
 g.fx.shockwave(450,360,380,14,.65);g.fx.burst(450,360,32,140,[.3,1,1]);g.fx.shake(.35);g.sfx('boss_phase');yield* g.wait(.7);
 g.fork(e.tween('alpha',.1,.65,'inQuad'));g.fx.flash(.35,[.5,1,1]);yield* g.wait(.7);
}};
/** 一笔（点列）是否围成面积 ≥1500 的闭环且圈住 (px,py)。复用 core/math 共享提取函数。 */
export function strokeEncloses(pts: readonly number[], px: number, py: number): boolean {
  const loops = extractLoops(pts, 1500, 120);
  for (let i = 0; i < loops.length; i++) if (pointInPoly(px, py, loops[i])) return true;
  return false;
}

const Wing:EnemyDef={
  sprite:'b_peng_wing',hp:220,score:5000,noCollide:true,drops:'ink',
  bone:{rot:{amplitude:.11,period:2.0,ease:'inOutSine'}},
  deform:{sway:.045,breath:.02,speed:2.6,weight:[.15,1]},
};
export const Peng:EnemyDef={sprite:'b_peng_body',hp:1,score:200000,noCollide:true,hits:[[0,140,55]],boss:{name:'衡天 · 鹏',phases:3,music:'finalboss'},*ai(e,g){
 const start=e.data.startPhase??1;
 e.invulnerable=true;e.x=450;e.y=250;const wings=[g.attach(e,Wing,[-225,140]),g.attach(e,Wing,[-225,140],{mirror:true})];wings.forEach(n=>mark(n,e,'red','刃 · 断翼永久削风','wing'));
 // 化鹏初展翼：从收拢态以 outBack 磅礴舒展 + 冲击波闪光
 e.scaleX=.75;e.scaleY=.75;g.fork(e.tween('scaleX',1,.65,'outBack'));g.fork(e.tween('scaleY',1,.65,'outBack'));
 for(const w of wings){w.offRot=w.mirror?-.42:.42;g.fork(w.tween('offRot',0,.75,'outBack'));}
 g.fx.shockwave(450,260,520,16,.8);g.fx.flash(.3,[1,.85,.4]);g.fx.shake(.3);g.caption('衡天','你要如何承担坠城？',2);
 if(start<=1)yield* g.phase(e,{hp:1700,time:38,name:'鹏断律 · 断翼选择风路'},function*(){e.invulnerable=false;e.data.weakWeapon='red';for(let k=0;;k++){const n=wings[k%2];if(!n.dead){g.fx.charge(n.x,n.y,60,1,[1,.4,.2]);yield* g.wait(1);g.force({x:n.x,y:660,radius:300,strength:60,duration:1.2,mode:'wind',vx:k%2?-1:1,vy:0});g.laser(n.x,n.y,PI/2+(k%2?.2:-.2),{warn:1,duration:.7,width:14,color:'amber',follow:n});}else{g.fx.burst(n.x,n.y,4,30,[.2,1,1]);yield* g.wait(1);}if(wings.every(n=>n.dead)){e.hp=0;return;}yield* g.wait(1.4/g.difficulty.aggression);}});
 const broken=wings.map(n=>n.dead);for(let i=0;i<2;i++)if(!wings[i].dead)wings[i].invulnerable=true;e.data.brokenWings=broken;
    if(start <= 2){
 g.clearBullets();const blast=yield* g.challenge({action:'bomb',title:'同舟九万里',hint:'爆发卸去审判甲；失手可射协同点',duration:2.4});
 const ns=[220,680,450].map(x=>g.attach(e,Node,[x-e.x,245]));ns.forEach((n,i)=>{mark(n,e,['red','blue','purple'][i],['曜雀 · 近点拆甲','青璃 · 守回墨区','墨鸢 · 定阵眼'][i],'ally');if(blast)n.hp*=.5;});
 yield* g.phase(e,{hp:900,time:38,name:'同舟协同 · 近发光节点射击'},function*(){e.invulnerable=true;let next=0;for(;;){for(let i=0;i<3;i++)ns[i].invulnerable=i!==next||Math.hypot(g.player.x-ns[i].x,g.player.y-ns[i].y)>360;if(ns[next]?.dead){g.player.ink=Math.min(1,g.player.ink+.35);g.drop('ink',ns[next].x,660);next++;g.clearBullets();if(next===3){e.hp=0;return;}g.caption(['曜雀','青璃','墨鸢'][next],['','回墨区已守住。','最后的阵眼交给我。'][next],2);}const side=next===1?0:1;if(!broken[side]){const x=side?730:170;g.fx.charge(x,530,55,1,[1,.4,.2]);yield* g.wait(1);g.force({x,y:660,radius:300,strength:50,duration:1.2,mode:'wind',vx:side?-1:1,vy:0});g.laser(x,440,PI/2,{warn:1,duration:.4,width:8,color:'amber'});}yield* g.wait(2.5/g.difficulty.aggression);}});
 for(const n of ns)if(!n.dead)g.remove(n);
    }
 // 核心从鹏胸显形。停火重画时保留残翼，直到封印落下才松脱。
 e.data.phase=3;e.invulnerable=true;e.data.bodyPhase='seal';
 e.data.weakWeapon=e.data.weakLabel=undefined;
 for(const wing of wings)wing.data.weakWeapon=wing.data.weakLabel=undefined;
 const core=g.attach(e,{...Node,invulnerable:true},[0,140]);
 mark(core,e,'purple','墨金核心','final');
 core.glow=2.5;
 core.tint=[1.65,1.15,.5];
 g.fx.charge(e.x,510,125,.85,[1.5,1,.3]);
 g.fork(e.moveTo(450,210,.85));
 g.fork(core.tween('scaleX',1.85,.85,'outBack'));
 g.fork(core.tween('scaleY',1.85,.85,'outBack'));
 yield* core.tween('offY',300,.85,'outCubic');
 while(!(yield* g.sealTarget(core,'一笔封天','圈住墨金核心，截断鹏翼的风'))){
   g.caption('墨鸢','绕着金心画一圈，回到起点再松手。',2);
   g.fx.charge(core.x,core.y,100,1,[1.5,1,.3]);
   yield* g.wait(1);
 }

 core.data.weakWeapon=core.data.weakLabel=undefined;
 g.fork(core.tween('offRot',2*PI,.55,'inQuad'));
 yield* core.tween('offY',140,.55,'inQuad');
 g.fx.shockwave(core.x,core.y,650,15,.8);
 g.fx.burst(core.x,core.y,60,260,[1.7,1.15,.35]);
 g.remove(core);
 g.caption('朱雀','一笔封天，山河归人。',3);
 g.bg(3,0,3);
 for(const wing of wings)if(!wing.dead){
   const side=wing.mirror?1:-1;
   g.fork(wing.tween('offX',side*420,.95,'outCubic'));
   g.fork(wing.tween('offY',360,.95,'inQuad'));
   g.fork(wing.tween('offRot',side*1.2,.95));
   g.fork(wing.tween('alpha',0,.95,'inQuad'));
 }
 yield* e.moveBy(0,105,.95,'inQuad');
 for(const wing of wings)if(!wing.dead)g.remove(wing);
 e.sealed=3;
}};
