import type { Co, G } from '../game/api';
import { cutMooring, spawnBoat } from './stage2_rescue';
import type { Enemy, EnemyDef } from '../game/enemy';
const PI=Math.PI;
const Node:EnemyDef={sprite:'s2_node',hp:90,radius:28,score:600,noCollide:true,explosion:'s'};
const Pearl:EnemyDef={sprite:'b_mirage_pearl',hp:100000,score:0,noCollide:true};
const Shell:EnemyDef={
  sprite:'b_mirage_shell',hp:1,invulnerable:true,noCollide:true,
  bone:{rot:{amplitude:.055,period:3.4,ease:'inOutSine'}},
  deform:{breath:.018,speed:1.9,weight:[0,1]},
};
const Head:EnemyDef={sprite:'b_mirage_head',hp:1,invulnerable:true,noCollide:true,deform:{sway:.02,breath:.015,speed:2.2,weight:[.1,1]}};
function part(g:G,e:Enemy,x:number,y:number,weapon:'red'|'blue'|'purple',label:string,hp=90):Enemy {
 const n=g.attach(e,Node,[x,y]);
 n.scaleX=n.scaleY=1.35;
 n.hp=n.maxHp=hp;n.data.weakWeapon=weapon;n.data.weakLabel=label;n.data.linkTo=e;n.data.contentRole='part';
 return n;
}
const finished=(n:Enemy)=>n.dead||n.sealed>0;
function erase(g:G,n:Enemy):void{if(!n.dead)g.remove(n);}
// 在拆机关的阶段用所有仍在场的机关耐久驱动血条，命中和援军都要立即反映出来。
function* trackParts(e:Enemy,nodes:Enemy[]):Co {
 const total=nodes.reduce((hp,n)=>hp+n.maxHp,0);
 while(e.hp>0){
   const remaining=nodes.reduce((hp,n)=>hp+(finished(n)?0:n.hp),0);
   e.hp=Math.ceil(e.maxHp*remaining/total);
   yield;
 }
}
/** 结构目标必须真实击破/圈封，时限只结束常规攻击，收尾保留安全可击窗口。 */
function* resolve(g:G,nodes:Enemy[],label:string):Co {
 if(nodes.some(n=>!finished(n))){g.clearBullets();g.caption('青璃',label,2.4);g.player.ink=Math.max(g.player.ink,0.7);}
 while(nodes.some(n=>!finished(n))){yield* g.wait(0.5);}
 nodes.forEach(n=>erase(g,n));
}
function* aimed(e:Enemy,g:G,interval=2.8):Co {
 for(;;){g.fx.charge(e.x,e.y+150,50,0.9,[0.2,1.2,1.4]);yield* g.wait(0.9);g.fan(e.x,e.y+150,g.aim(e.x,e.y+150),3,0.7,160,{shape:'rice',color:'cyan'});yield* g.wait(interval/g.difficulty.aggression);}
}
// 已救下的船从下游赶来，各负责一处机关。援军只在实际到场时出手。
function sendBoats(g:G,targets:Enemy[],label:string):void {
  if(!targets.length) return;
  g.caption('老盾',`${targets.length} 艘灯舟前来接应，船工帮你拆${label}！`,2.6);
  for(const target of targets){
    const boat=spawnBoat(g,target.x,1090);
    boat.data.weakLabel='灯舟';
    boat.data.weakWeapon='blue';
    boat.data.linkTo=target.id;
    boat.tint=[1.5,1.2,.7];boat.glow=1.7;
    // 船自行离场，玩家先一步击破目标时也不会被阶段切换截住。
    boat.run((function*():Co {
      yield* boat.moveTo(target.x,target.y+160,.8);
      if(!finished(target)){
        g.fx.burst(target.x,target.y,18,155,[1.7,1.2,.5]);
        g.damage(target,target.hp,target.x,target.y,true,'ink');
      }
      boat.data.linkTo=boat.data.weakWeapon=boat.data.weakLabel=undefined;
      boat.vx=boat.x<450 ? -260 : 260;
      boat.vy=300;
      yield* boat.tween('alpha',0,.8);
      erase(g,boat);
    })());
  }
}

export const Pagoda:EnemyDef={sprite:'m_pagoda',hp:1,score:30000,drops:['medal','ink'],explosion:'xl',invulnerable:true,boss:{name:'宝塔 · 锁名断链',phases:3},
 *ai(e,g):Co {
 const start=e.data.startPhase??1;
 if(start===3)e.scaleY=.6;
 yield* e.moveTo(450,start===3?300:210,2);
    if(start <= 1){
const chains=[part(g,e,-220,160,'red','下层链'),part(g,e,220,180,'red','中层链'),part(g,e,0,225,'purple','上层锁')];
 yield* g.phase(e,{hp:650,time:20,name:'逐层断链'},function*():Co {
   g.fork(trackParts(e,chains));
   sendBoats(g,chains.slice(0,g.rescued),'塔链');
   let next=0;
   for(;;){
     const broken=chains.filter(finished).length;
     e.scaleY=1-.12*broken;
     if(broken===chains.length){e.hp=0;return;}
     if(g.t>=next){
       for(const n of chains) if(!finished(n)) g.laser(n.x,n.y,PI/2,{warn:1,duration:.6,width:7,color:'violet',follow:n});
       next=g.t+3/g.difficulty.aggression;
     }
     yield;
   }
 });
 yield* resolve(g,chains,'射断剩下的锁链，塔身就会下沉。');
    }
    if(start <= 2){
 e.invulnerable=true;
 yield* g.phase(e,{hp:300,time:3,name:'断层下沉'},function*():Co{
   g.fork(e.tween('scaleY',.6,.55,'outBack'));
   g.fx.shockwave(e.x,e.y,220,9,.5);g.fx.shake(.28);g.fx.burst(e.x,e.y,25,120,[.5,1.2,1.3]);
   yield* e.moveTo(450,300,1.25);
   e.hp=0;
 });
    }
 e.invulnerable=true;
 // 塔身沉下后把核心垂到檐外，否则塔的无敌遮罩会吞掉正面火力。
 const core=part(g,e,0,270,'blue','塔心散热',200);
 yield* g.phase(e,{hp:500,time:18,name:'原契塔心'},function*():Co{
   g.fork(aimed(e,g,3));
   yield* trackParts(e,[core]);
 });yield* resolve(g,[core],'塔心已露，取回原契。');e.scaleY=1;
 }};
export const Mirage:EnemyDef={sprite:'b_mirage_body',hp:1,score:80000,explosion:'xl',invulnerable:true,boss:{name:'蜃 · 藏灯',phases:6,music:'mirage'},
 *ai(e,g):Co {
 const start=e.data.startPhase??1;let dock=-1;
 yield* e.moveTo(450,230,2.4);
 const left=g.attach(e,Shell,[-255,-25]);const right=g.attach(e,Shell,[-255,-25],{mirror:true});g.attach(e,Head,[0,-65]);
 const pearl=g.attach(e,Pearl,[0,185]);pearl.phaseLock=true;pearl.data.weakWeapon='blue';pearl.data.weakLabel='实珠 · 双波纹';pearl.data.linkTo=e;
 e.run((function*():Co{for(;;){const d=pearl.maxHp-pearl.hp;pearl.hp=pearl.maxHp;if(!pearl.invulnerable)e.hp-=d;yield;}})());
 const open=(yes:boolean)=>{pearl.invulnerable=!yes;pearl.data.decorative=!yes;pearl.alpha=yes?1:0.45;};
    if(start <= 1){
 // 一：实珠始终有无遮挡窗口，空框幻珠可射/可封，消失后削减扰射。
 const phantoms=[part(g,e,-240,190,'purple','虚珠 · 空框',65),part(g,e,240,190,'purple','虚珠 · 空框',65)];phantoms.forEach(n=>{n.alpha=0.45;});open(true);
 yield* g.phase(e,{hp:700,time:20,name:'听潮辨珠'},function*():Co{sendBoats(g,phantoms.slice(0,g.rescued),'幻珠');for(;;){for(const p of phantoms)if(!finished(p))g.shoot(p.x,p.y,PI/2,100,{shape:'orb',color:'violet'});g.fan(pearl.x,pearl.y,g.aim(pearl.x,pearl.y),3,0.6,150,{shape:'rice',color:'cyan'});yield* g.wait(2.8/g.difficulty.aggression);}});phantoms.forEach(n=>erase(g,n));
    }
    if(start <= 2){
 // 二：首次破壳永久决定安全侧；剩余壳只压自身一侧。
 e.invulnerable=true;open(false);const hinges=[part(g,e,-290,210,'red','左壳铰链',150),part(g,e,290,210,'red','右壳铰链',150)];let chosen=false;
 yield* g.phase(e,{hp:650,time:22,name:'拆壳渡口 · 先打哪侧就从哪侧渡河'},function*():Co{
   g.fork(trackParts(e,hinges));
   let next=0;
   for(;;){
     for(let i=0;i<2;i++){
       if(finished(hinges[i])){
         if(!chosen){dock=i===0?-1:1;chosen=true;}
         (i===0?left:right).alpha=.22;
       } else if(g.t>=next) {
         g.laser(hinges[i].x,hinges[i].y,PI/2,{warn:1.1,duration:.55,width:10,color:'red',follow:hinges[i]});
       }
     }
     if(hinges.every(finished)){e.hp=0;return;}
     if(g.t>=next) next=g.t+3.5/g.difficulty.aggression;
     yield;
   }
 });
 e.invulnerable=true;
 if(!chosen){
   yield* g.until(()=>hinges.some(finished));
   dock=finished(hinges[0]) ? -1 : 1;
 }
 yield* resolve(g,hinges,'射掉另一侧的铰链，打开水道。');left.alpha=right.alpha=.18;
    }
 const shellExit=dock;
 if(start>=3)left.alpha=right.alpha=.18;
    if(start <= 3){
 // 三：首个节点决定资源停靠位置，逐点断链反馈。
 e.invulnerable=true;open(false);
 const towers=[part(g,e,-245,230,'purple','西楼锁名',100),part(g,e,0,265,'purple','中楼锁名',100),part(g,e,245,230,'purple','东楼锁名',100)];
 const released=new Set<Enemy>();
 const release=()=>{
   for(const n of towers){
     if(!finished(n)||released.has(n))continue;
     if(!released.size){
       dock=Math.sign(n.x-e.x)||dock;
       g.drop('ink',n.x,n.y+200);
     }
     released.add(n);
     g.fx.burst(n.x,n.y,24,150,[.5,1.3,1.4]);
     erase(g,n);
   }
 };
 yield* g.phase(e,{hp:700,time:20,name:'三楼锁名'},function*():Co{
   g.fork(trackParts(e,towers));
   const far=g.player.x<450 ? towers[2] : towers[0];
   sendBoats(g,[towers[1],far].slice(0,Math.max(0,g.rescued-2)),'楼锁');
   let next=0;
   while(released.size<towers.length){
     release();
     if(g.t>=next){
       for(const n of towers)if(!finished(n))g.shoot(n.x,n.y,PI/2,115,{shape:'orb',color:'violet'});
       next=g.t+2.7/g.difficulty.aggression;
     }
     yield;
   }
 });
 e.invulnerable=true;g.clearBullets();g.player.ink=1;
 while(released.size<towers.length){release();yield;}
    }
 // 四：第一处破壳的渡口会避开潮墙。到达渡口能提前打开实珠，错过仍可正面射击。
 const rescue=spawnBoat(g,450+shellExit*255,665);rescue.glow=1.6;
 if(start<=4){
   g.clearBullets();e.invulnerable=true;open(false);
   g.caption('青璃',`飞到${shellExit<0?'左':'右'}侧灯舟下方避潮，别碰红线！`,3);
   g.fx.charge(rescue.x,870,100,2.3,[.3,1.6,1.4]);
   for(const x of [450,450-shellExit*250]){
     g.laser(x,410,PI/2,{warn:2.3,duration:.45,width:60,color:'red'});
   }
   g.force({x:450,y:760,radius:950,strength:55,duration:2,mode:'wind',vx:shellExit,vy:0});
   yield* g.wait(2.3*g.difficulty.warn);
   const sheltered=g.player.alive && Math.abs(g.player.x-rescue.x)<150 && g.player.y>rescue.y;
   if(sheltered){
     g.sfx('counter_success');g.fx.shockwave(rescue.x,rescue.y,220,4,.45);
     g.drop('ink',rescue.x,rescue.y);
   }
   open(true);
   yield* g.phase(e,{hp:sheltered?360:520,time:9,name:sheltered?'灯舟挡潮 · 实珠受损':'潮退 · 射击中央实珠'},function*():Co{yield* aimed(e,g,3.5);});
 }
 // 五：镜架拴住候灯的船，先划缆；错过可改用射击拆除两侧镜架。
 g.clearBullets();e.invulnerable=true;open(false);
 g.fork(left.tween('offRot',-.55,.75,'outBack'));g.fork(right.tween('offRot',.55,.75,'outBack'));
 rescue.mirror=dock>0;
 g.fork(rescue.moveTo(450+dock*245,665,.8));g.fx.shake(.18);yield* g.wait(.8);
 g.fork(pearl.tween('offY',240,.75,'outCubic'));g.fx.shockwave(pearl.x,pearl.y,240,10,.55);
 yield* g.wait(.8);
 if(start<=5){
   const cut=yield* cutMooring(g,rescue,450,5);
   if(cut!==undefined){
     rescue.data.cue='castOff';rescue.data.savedAt=g.t;
     rescue.data.savedX=rescue.x;rescue.data.savedY=rescue.y;
     g.sfx('counter_success');g.drop('ink',rescue.x,rescue.y);e.data.rescueBoost=true;
   } else {
     const braces=[part(g,e,-230,285,'red','左镜架',90),part(g,e,230,285,'red','右镜架',90)];
     g.laser(450,410,PI/2,{warn:1.6,duration:.45,width:12,color:'red'});
     yield* resolve(g,braces,'避开红线，射断两座镜架也能放船。');
   }
   g.fx.shockwave(rescue.x,rescue.y,180,7,.55);
   g.fork(rescue.moveTo(450+dock*285,545,1.2));
   e.data.rescueSide=dock;open(true);
   yield* g.phase(e,{hp:cut!==undefined?420:600,time:14,name:'灯舟开路 · 射击实珠'},function*():Co{
     for(;;){g.fan(450-dock*220,400,PI/2,3,.7,140,{shape:'rice',color:'cyan'});yield* g.wait(3/g.difficulty.aggression);}
   });
 }else{
   rescue.x=450+dock*285;rescue.y=545;open(true);
 }
 // 六：从刚才射击的实珠上解下名字，送回玩家打开的渡口。
 rescue.data.cue=undefined;
 e.data.phase=6;e.invulnerable=true;
 pearl.invulnerable=true;
 pearl.data.weakWeapon='purple';pearl.data.weakLabel='姓名珠';
 pearl.glow=2.4;
 g.fx.charge(pearl.x,e.y+330,110,.7,[.4,1.2,1.4]);
 yield* pearl.tween('offY',330,.7,'outCubic');
 while(!(yield* g.sealTarget(pearl,'还名一笔','圈住姓名珠，把名字送回灯舟'))){
   g.caption('青璃','沿珠子外缘画一圈，收笔时接回起点。',2);
   g.fx.charge(pearl.x,pearl.y,100,1,[.4,1.2,1.4]);
   yield* g.wait(1);
 }

 pearl.data.weakWeapon=pearl.data.weakLabel=undefined;
 pearl.tint=[1.6,1.1,.5];
 g.fork(pearl.tween('offX',rescue.x-e.x,1.05));
 g.fork(pearl.tween('scaleX',.42,1.05));
 g.fork(pearl.tween('scaleY',.42,1.05));
 yield* pearl.tween('offY',rescue.y-e.y-110,.5,'outCubic');
 yield* pearl.tween('offY',rescue.y-e.y,.55,'inQuad');
 erase(g,pearl);
 rescue.glow=2.8;rescue.tint=[1.6,1.25,.85];
 g.fx.shockwave(rescue.x,rescue.y,260,9,.75);
 g.fx.burst(rescue.x,rescue.y,34,130,[1.7,1.25,.45]);
 g.caption('藏灯','让他们自己选归处。',2.4);
 yield* rescue.moveBy(dock*225,-235,1.5,'inQuad');
 erase(g,rescue);
 g.fx.burst(e.x,e.y,70,200,[.4,1.5,1.7]);
 }};
