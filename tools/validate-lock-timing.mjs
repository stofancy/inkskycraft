// node tools/validate-lock-timing.mjs。第二幕三组锁、鲲眼，模拟真实墨耗、按帧收笔、射击与掉命。
// 独立演练直接入段，保留精灵挂点与圆形碰撞，省略绘制、声音和像素遮罩。
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches:false });
const entry = 'lock-timing';
const { module:{ World, Pagoda, Mirage, Kun, ALL_SPRITES } } = await runnerImport(entry, {
  configFile:false, plugins:[{
    name:entry, resolveId:id=>id===entry ? entry : null,
    load:id=>id===entry ? `
      export { World } from '/src/game/world.ts';
      export { Kun } from '/src/stages/stage3_boss.ts';
      export { Pagoda, Mirage } from '/src/stages/stage2_boss.ts';
      export { ALL_SPRITES } from '/src/art/index.ts';
    ` : null,
  }],
});
const sprites = new Map(ALL_SPRITES.map(s=>[s.id,s]));
const quiet = new Proxy({}, {get:()=>()=>{}});
const renderer = new Proxy({
  atlas:{get:id=>({id,radius:0,anchors:{},...sprites.get(id),frames:[{}],maskR:0})},
  bgParams:Array.from({length:4},()=>[0,0,0,0]), post:{shake:[0,0],waves:[]},
}, {get:(o,k)=>o[k]??quiet});

function begin(kind, {level=1, difficulty='normal', rescued=0}={}) {
  const input={device:'keyboard',axisX:0,axisY:0,pressed:()=>false,down:()=>false,consume:()=>{}};
  const w=new World(renderer,quiet,quiet,input), p=w.player;
  w.setDifficulty(difficulty);
  w.newGame(1745);
  w.resetStage();
  const gaze=kind==='eye';
  w.stageIndex=gaze?3:2;
  w.companions.setTestSelection([]);
  w.progression.brushLevel=level;
  if(rescued)w.recordRescue(rescued);
  p.autoFire=false;
  p.ink=1;
  const tower=kind==='chain', phase={chain:1,hinge:2,lock:3,eye:1}[kind];
  w.root.run(w.boss(gaze?Kun:tower?Pagoda:Mirage,450,tower?-180:-240,{startPhase:phase,warning:false,music:false}));
  const tick=()=>w.tick(1/60);
  function until(done,limit=360){
    while(!done() && limit-->0)tick();
    assert.ok(done(),kind+' '+w.t.toFixed(2)+'s '+done);
  }
  until(()=>w.fightingBoss);
  const boss=w.bossE, parts=gaze?boss.shotWindows:boss.data.parts;
  assert.equal(gaze ? parts[0].data.bodyPhase : boss.data.partType,kind);
  function circle(targets){
    const xs=targets.map(n=>n.x), ys=targets.map(n=>n.y);
    const x=(Math.min(...xs)+Math.max(...xs))/2, y=(Math.min(...ys)+Math.max(...ys))/2;
    const rx=Math.max(...xs)-x+75, ry=Math.max(...ys)-y+75;
    assert.ok(w.brush.pointerDown(1,x,y+ry),kind+' 未能起笔');
    for(let i=1;i<=26;i++){
      const a=i*Math.PI/13;
      w.brush.pointerMove(1,x+rx*Math.sin(a),y+ry*Math.cos(a),i===26);
      tick();
    }
    tick();
  }
  return {w,p,boss,parts,input,tick,until,circle};
}

for(const kind of ['chain','hinge','lock']){
  // 最低和最高笔力，分别套住整组。普通档另测按出生顺序快速逐个圈，在亮起前不能直接拆锁。
  for(const [difficulty,level] of [['normal',1],['easy',5]]){
    const {boss,parts,circle}=begin(kind,{difficulty,level});
    circle(parts);
    for(const n of parts)assert.ok(!n.dead && !n.sealed && n.hp>0 && n.hp<n.maxHp,kind+' 大圈跳过或没有磨损 '+n.data.weakLabel);
    console.log(kind,difficulty,'笔力',level,'整圈后',boss.hp,'/',boss.maxHp);
  }
  {
    const {parts,tick,circle}=begin(kind);
    for(const n of parts){
      circle([n]);
      for(let i=0;i<21;i++)tick();
    }
    assert.ok(parts.some(n=>!n.dead),kind+' 开局连圈跳过整段');
  }
  // 先试右岸暗锁，再等它亮起。前一次笔印没干也能立即打断，左岸保留。
  for(const difficulty of ['normal','hard']){
    const {w,boss,parts,circle,until}=begin(kind,{difficulty});
    const right=parts.find(n=>n.x>550);
    assert.ok(!right.data.charging && !right.data.volley);
    circle([right]);
    assert.ok(!right.dead && !right.sealed && right.hp>0 && right.hp<right.maxHp);
    until(()=>right.data.charging || right.data.volley);
    assert.ok(right.glow>=2 && right.data.sealImpactUntil>w.t);
    circle([right]);
    assert.ok(right.dead && !parts[0].dead,kind+' 亮锁反制失败');
    assert.equal(boss.data[{chain:'bank',hinge:'shellExit',lock:'dock'}[kind]],1);
    assert.ok(!w.lasers.some(l=>!l.dead && l.o.follow===right));
  }
  // 普通一级火力不执笔，只靠按方向跟靶，超时仍能把剩下的锁打完。
  {
    const {w,p,boss,tick,input}=begin(kind);
    const parts=boss.data.combatTargets;
    p.autoFire=true;
    let frames=0;
    while(parts.some(n=>!n.dead) && frames++<2700 && p.lives>=0){
      const target=parts.find(n=>!n.dead);
      const beam=w.lasers.find(l=>!l.dead && !l.fading && l.o.follow===target && l.o.warn-l.t<.25);
      const x=target.x+(beam ? Math.sign(450-target.x)*100 : 0);
      input.axisX=Math.abs(x-p.x)>14?Math.sign(x-p.x):0;
      tick();
    }
    assert.ok(parts.every(n=>n.dead),kind+' 一级射击未能完成');
    console.log(kind,'一级射击',(frames/60).toFixed(2),'秒，余命',p.lives);
  }
}

// 困难渡口满血高于一级圈伤，仍应能从首次预警直接打断。
{
  const {parts,circle}=begin('hinge',{difficulty:'hard'});
  const [left,right]=parts;
  assert.ok(left.data.charging && left.hp===left.maxHp);
  circle([left]);
  assert.ok(left.dead && !right.dead,'困难渡口满血反制失败');
}

// 两船负责两侧，中央仍留给玩家。先磨中链，援船不得受锁芯时机或笔痕影响。
{
  const {parts,circle,until}=begin('chain',{rescued:2});
  const [left,right,middle]=parts;
  circle([middle]);
  until(()=>left.dead && right.dead,100);
  assert.ok(left.data.byBoat && right.data.byBoat && !middle.dead);
}

// 三船能拆光三链，塔轴仍要迎击。圈停直光后换岸夹射，再截应同时撤去两束。
{
  const {w,boss,parts,circle,until}=begin('chain',{rescued:3});
  const axle=boss.data.axle;
  until(()=>axle.data.charging);
  assert.ok(parts.every(n=>n.dead && n.data.byBoat));
  const x=axle.x;
  for(const count of [1,2]){
    until(()=>axle.data.charging);
    const beams=w.lasers.filter(l=>!l.dead && l.o.follow===axle);
    assert.equal(beams.length,count);
    if(count===2)assert.ok((axle.x-450)*(x-450)<0);
    circle([axle]);
    assert.ok(beams.every(l=>l.dead) && axle.data.bloomBroken && !w.bulletCount());
  }
}

// 不输出直到停火，确认没有自动清锁。最后一笔仍能救场。
{
  const {w,parts,circle,until}=begin('hinge');
  until(()=>!w.fightingBoss,1500);
  assert.ok(parts.every(n=>!n.dead));
  circle(parts);
  assert.ok(parts.every(n=>n.dead),'停火后未能圈锁补救');
}

// 只有聚光预警内的单眼圈封才能断光。拆眼和截光立即停止同一股吸力。
for (const device of ['touch','keyboard','gamepad','both','early','destroy']) {
  const {w,p,parts,input,tick,circle,until}=begin('eye',{difficulty:'hard',level:1});
  const eye=parts.find(n=>n.data.charging);
  if(device==='early')circle([eye]);
  until(()=>eye.data.gazeBeam);
  const beam=eye.data.gazeBeam;
  if(device==='both')circle(parts);
  if(device==='early'||device==='both'){
    assert.ok(eye.hp<eye.maxHp && !beam.dead);
    until(()=>beam.t>=beam.o.warn);
    continue;
  }
  if(device==='destroy')w.damage(eye,eye.hp*2,eye.x,eye.y,true,'ink');
  else if(device==='touch')circle([eye]);
  else {
    input.device=device;
    assert.ok(w.hud(60).boss.hint.includes(device==='gamepad'?'RT':'C'));
    let pressing=true;
    input.pressed=input.down=k=>pressing&&k==='brush';
    tick();
    input.pressed=()=>false;
    until(()=>w.hud(60).boss.hint==='松手圈住亮眼',72);
    pressing=false;
    tick();
  }
  tick();
  assert.ok(beam.dead && !parts[1].dead && !w.forces.length,device+' 仍在吸附或误伤另一眼');
  if(device!=='destroy')assert.ok(!eye.dead && w.hud(60).boss.hint.includes('光柱已断'),device);
  assert.equal(p.lives,p.startLives);
}
console.log('键盘、手柄、指绘都能在预警内单圈截光，抢圈和套双眼仍会出光');
