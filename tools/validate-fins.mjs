// node tools/validate-fins.mjs。普通云垣，保留真实发射、部件命中、援雷和受击，无绘制和像素掩模。
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches:false });
const entry = 'fin-test';
const { module:{ World, Kun, ALL_SPRITES } } = await runnerImport(entry, {
  configFile:false, plugins:[{
    name:entry, resolveId:id=>id===entry ? entry : null,
    load:id=>id===entry ? `
      export { World } from '/src/game/world.ts';
      export { Kun } from '/src/stages/stage3_boss.ts';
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

function begin(y, shoot, rescued=5) {
  const input = {device:'keyboard',axisX:0,axisY:0,pressed:()=>false,down:()=>false,consume:()=>{}};
  const w = new World(renderer,quiet,quiet,input), p=w.player;
  w.setDifficulty('normal');
  w.newGame(1745);
  w.resetStage();
  w.stageIndex=3;
  w.recordRescue(rescued);
  // 晓山、灯河和云垣合计九次成长。复现主线实战里的散射与伙伴等级。
  Object.assign(p,{x:450,y,autoFire:shoot,power:7,missile:4,ink:1,invuln:0,entering:0});
  w.progression.brushLevel=3;
  for(const id of ['R1','W1','I1','Q1','R4','W4','W3','I4','Q4'])w.progression.talents.set(id,1);
  for(const member of w.companions.team)if(['chiyan','moyuan'].includes(member.kind))member.level=3;
  w.root.run(w.boss(Kun,450,-180,{warning:false,music:false,startPhase:2}));
  const tick=()=>w.tick(1/60);
  for(let i=0;i<300&&!w.fightingBoss;i++)tick();
  assert.equal(w.bossE?.data.phase,2);
  const fins=w.enemies.filter(e=>e.data.bodyPhase==='fin');
  assert.equal(fins.length,2);
  return {w,p,input,fins,tick};
}

// 同一列的鳍吃更高倍率；抬鳍出招或引雷卸甲后亮起并吃足额外伤害，画笔始终可穿甲。
{
  const {w,p,fins,tick}=begin(850,false,0);
  assert.match(w.hud(60).boss.hint,/鳍下/);
  for(const target of fins){
    p.x=target.x;
    tick();
    for(const fin of fins){
      const aimed=fin===target, hp=fin.hp;
      assert.equal(fin.tint[0]>1,false);
      w.damage(fin,10,fin.x,fin.y,true,'red');
      assert.ok(Math.abs((hp-fin.hp)-(aimed?7.3:4.3))<1e-6);
      const before=fin.hp;
      w.damage(fin,10,fin.x,fin.y,true,'ink');
      assert.equal(before-fin.hp,10);
    }
    target.data.cue='finWave';
    tick();
    assert.equal(target.tint[0]>1,true);
    const cueHp=target.hp;
    w.damage(target,10,target.x,target.y,true,'red');
    assert.ok(Math.abs((cueHp-target.hp)-12.5)<1e-6);
    target.data.cue=undefined;
  }
}

// 完成五街时，右鳍吃正击、左鳍吃余雷。没有射击也要按原伤害结算。
{
  const {fins,tick}=begin(850,false);
  for(let i=0;i<140;i++)tick();
  assert.deepEqual(fins.map(f=>f.maxHp-f.hp),[90,250]);
}

function fight(y, chase) {
  const {w,p,input,fins,tick}=begin(y,true);
  let pen, frame=0;
  while(frame<1500 && w.fightingBoss && w.bossE.hp>0 && p.alive && !p.deathbombT){
    if(chase && frame%3===0){
      const target=fins.find(n=>!n.dead && (n.data.cue || n.data.exposed)) ?? fins.find(n=>!n.dead);
      if(!target)break;
      const {x,y}=target;
      const pillar=w.enemies.find(e=>!e.dead && e.data.cue==='lightning');
      const goalX=pillar && pillar.data.weakWeapon==='red'
        ? (pillar.x<450 ? pillar.x+64 : pillar.x-64)
        : x;
      input.axisX=Math.abs(p.x-goalX)>14 ? Math.sign(goalX-p.x) : 0;
      const needsSeal=target.data.lastSealedAt===undefined
        || (target.data.wave && !(target.data.lastSealedAt>=target.data.wave.start));
      // 抬鳍或初次开场各圈封一次，亮红雷柱时横移引雷，后续交给站位、普通射击和截浪引雷。
      if(!pen && !pillar && needsSeal && w.brush.pointerDown(1,x,y+75))pen={x,y,i:0};
    }
    if(pen){
      const t=++pen.i/26;
      w.brush.pointerMove(1,pen.x+75*Math.sin(2*Math.PI*t),pen.y+75*Math.cos(2*Math.PI*t),t===1);
      if(!w.brush.active)pen=null;
    }
    tick();
    frame++;
  }
  const hit=!p.alive || p.deathbombT>0;
  if(chase){
    assert.ok(!hit && fins.every(n=>n.dead) && w.bossE.hp===0,'追鳍圈封未能无伤拆掉双鳍');
    assert.ok(fins.every(n=>n.data.lastSealedAt!==undefined),'未验证两次圈封');
  }else assert.ok(hit && w.bossE.hp>0,'中线挂机跳过了双鳍 '+y);
  console.log(chase?'追鳍圈封':'中线射击',y,'实操秒数',(frame/60).toFixed(2),'余血',Math.round(w.bossE.hp));
}
for(const y of [720,850,1050])fight(y,false);
fight(850,true);
