// node tools/validate-lantern-rank.mjs。用第二幕检查点和实际画笔，跳过绘制。
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({matches: false});
const entry = 'lanternRankTests';
const {module: {World, STAGE2, ALL_SPRITES}} = await runnerImport(entry, {
  configFile: false,
  plugins: [{
    name: entry,
    resolveId: id => id === entry ? entry : null,
    load: id => id === entry ? `
      export {World} from '/src/game/world.ts';
      export {STAGE2} from '/src/stages/stage2.ts';
      export {ALL_SPRITES} from '/src/art/index.ts';
    ` : null,
  }],
});
console.error = (...args) => { throw args.find(arg => arg instanceof Error) ?? new Error(args.join(' ')); };
const sprites = new Map(ALL_SPRITES.map(s => [s.id, s]));
const quiet = new Proxy({}, {get: () => () => {}});
const renderer = new Proxy({
  atlas: {get: id => ({id, radius: 0, anchors: {}, ...sprites.get(id), frames: [{}], maskR: 0})},
  bgParams: Array.from({length: 4}, () => [0, 0, 0, 0]), post: {shake: [0, 0], waves: []},
  setQuality() {}, setRenderScale() {}, setBackground() {},
}, {get: (obj, key) => obj[key] ?? quiet});

function enter(cp, diff = 'normal', color) {
  const input = {device:'keyboard', axisX:0, axisY:0, down:()=>false, pressed:()=>false, consume:()=>false, weaponPick:()=>null};
  const w = new World(renderer, quiet, quiet, input);
  w.setDifficulty(diff);
  w.newGame();
  w.resetStage();
  w.stageIndex = 2;
  Object.assign(w.player, {x:335, y:760, entering:0, invuln:0, autoFire:false, ink:1});
  if (color) {
    Object.assign(w.player, {x:450, y:955, power:8, missile:4, autoFire:true});
    w.player.setWeapon(color,false);
    const talents = {red:['R1','R4'], blue:['B1','B4'], purple:['T1','T4']};
    for (const card of [...talents[color],'Q1','Q4']) w.progression.talents.set(card,1);
    for (const member of w.companions.team) member.level = 3;
  }
  w.checkpointTarget = cp;
  w.root.run(STAGE2.script(w));
  const tick = () => w.tick(1/60);
  const to = t => { while (w.t < t) tick(); };
  const shots = () => w.bullets.list.filter(b => !b.dead);
  tick();
  assert.equal(w.currentCheckpoint, cp);
  return {w, tick, to, shots, input};
}

function seal(w, e) {
  assert(w.brush.pointerDown(1, e.x+60, e.y));
  for (let i=1; i<=24; i++) {
    const a = i*Math.PI/12;
    w.brush.pointerMove(1, e.x+60*Math.cos(a), e.y+60*Math.sin(a), i===24);
  }
  assert(e.dead || e.sealed);
}

for (const cp of ['W05','W13']) {
  // 满级横扫经过主灯旁边时应见到先手，瞄准或落笔仍可主动拆掉。
  for (const color of ['red','blue','purple']) {
    const {w, tick, shots, input} = enter(cp,'normal',color);
    for (let n=1; n<48; n++) {
      if (n%6===0) input.axisX = Math.sign(450+216*Math.sin(n/60*.88)-w.player.x);
      tick();
    }
    assert(shots().length>0, cp+' '+color);
  }
  for (const target of ['none','lamp','left','right','both','late']) {
    const {w, to, shots} = enter(cp);
    to(.45);
    const fleet = w.liveEnemies();
    const [lamp,left,right] = fleet;
    assert.equal(fleet.length,3);
    assert.equal(lamp.data.cue,'lanternRank');
    assert(left.data.linkTo===lamp && right.data.linkTo===lamp);
    assert.equal(shots().length,0);
    if (target==='lamp') seal(w,lamp);
    if (target==='left' || target==='both') seal(w,left);
    if (target==='right' || target==='both') seal(w,right);
    if (target==='late') {
      to(.8);
      assert.equal(shots().length,2);
      seal(w,lamp);
    }
    to(1.55);
    const expected = {none:[3,3], lamp:[0,0], left:[0,3], right:[3,0], both:[0,0], late:[1,1]};
    assert.deepEqual([-1,1].map(d=>shots().filter(b=>d*(b.x-335)>0).length), expected[target], cp+' '+target);
    assert(fleet.every(e=>!e.data.linkTo && !e.data.weakWeapon && !e.data.cue && !e.data.shotArmor));
    assert.equal(w.liveEnemies().some(e=>e.data.cue==='lockOn' && e.data.mark), cp==='W13');
  }
}

for (const diff of ['easy','normal','hard']) {
  const {w, tick, to, shots} = enter('W05',diff);
  const fleet = w.liveEnemies();
  w.player.y = 550;
  to(1.55);
  const wave = shots();
  assert.equal(wave.length,diff==='easy' ? 4 : 6);
  while (wave.some(b=>b.y<600) && w.t<5) {
    assert(wave.every(b=>Math.abs(b.x-335)>65));
    tick();
  }
  assert(wave.every(b=>b.y>=600));
  assert(w.player.alive && !w.player.invuln);
  while (!w.liveEnemies().some(e=>e.data.cue==='rope') && w.t<8) tick();
  assert(w.liveEnemies().some(e=>e.data.cue==='rope'));
  assert(fleet.every(e=>e.dead));
  assert.equal(shots().length,0);
}
const market = enter('W63');
market.to(.65);
assert.equal(market.w.liveEnemies().filter(e=>e.data.enemyType==='lantern' && !e.data.cue && !e.data.linkTo).length,3);
console.log('灯阵先手、断翼、截后手、中缝、救援清场、点名与灯市通过');
