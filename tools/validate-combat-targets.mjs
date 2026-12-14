// node tools/validate-combat-targets.mjs · 用实际关卡和 World.damage 检查折算，不测瞄准和碰撞。
import { build } from 'vite';
import assert from 'node:assert/strict';

const entry = 'combat-targets';
const [{ output }] = await build({
  configFile: false, logLevel: 'error', define: { 'import.meta.url': JSON.stringify(import.meta.url) },
  build: { write: false, lib: { entry, formats: ['es'], fileName: 'test' } },
  plugins: [{ name: entry, resolveId: id => id.endsWith('/' + entry) ? entry : null, load: id => id !== entry ? null : `
    export { World } from '/src/game/world.ts';
    export { Serpent, Sparrow } from '/src/stages/stage1_boss.ts';
    export { Pagoda, Mirage } from '/src/stages/stage2_boss.ts';
    export { Leigong } from '/src/stages/stage3_leigong.ts';
    export { Kun, Peng } from '/src/stages/stage3_boss.ts';
    export { readCombatLogs } from '/src/game/combat-log.ts';
    export { ALL_SPRITES } from '/src/art/index.ts';` }],
});
globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });
const local = new Map();
Object.defineProperty(globalThis, 'localStorage', { value: { getItem:k => local.get(k), setItem:(k,v) => local.set(k,v) } });
const { World, Serpent, Sparrow, Pagoda, Mirage, Leigong, Kun, Peng, readCombatLogs, ALL_SPRITES } =
  await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const defs = new Map(ALL_SPRITES.map(s => [s.id, s]));
const quiet = new Proxy({}, { get: () => () => {} });
const renderer = new Proxy({
  post: { shake: [0, 0], waves: [] },
  atlas: { get: id => ({ id, radius: 0, anchors: {}, ...defs.get(id), frames: [{}], maskR: 0 }) },
  bgParams: Array.from({ length: 4 }, () => [0, 0, 0, 0]),
}, { get: (o, k) => o[k] ?? quiet });

for (const [def, phase] of [[Pagoda,1], [Pagoda,3], [Mirage,1], [Leigong,2], [Peng,2], [Kun,3], [Serpent,3]]) {
  const input = { device:'keyboard', axisX:0, axisY:0, down:()=>false, weaponPick:()=>null, pressed:()=>false, consume:()=>{} };
  const w = new World(renderer, quiet, quiet, input);
  w.setDifficulty('normal');
  w.newGame();
  w.resetStage();
  Object.assign(w.player, { x:450, y:1040, entering:0, invuln:999, autoFire:false });
  w.journal.start('演武');
  w.root.run(w.boss(def, 450, -100, { warning:false, startPhase:phase, music:false }));
  for (let i = 0; i < 1100; i++) {
    w.tick(1/60);
    const h = w.bossE;
    if (!h || h.data.phase !== phase || !w.bossPhaseLimit) continue;
    if (h.data.offer) break;
    const parts = h.data.combatTargets ?? h.data.paperBattle?.register?.rows.map(r => r.part);
    if (def === Peng && parts) Object.assign(w.player, { x:parts[0].x, y:parts[0].y + 100 });
    const target = parts?.find(p => !p.invulnerable && !p.dead);
    if (!target) continue;
    w.damage(target, 12, target.x, target.y, true, 'blue');
    w.tick(1/60);
    break;
  }
  w.journal.save();
  const bar = readCombatLogs().runs[0].bars.at(-1);
  assert.equal(bar?.phase, phase, def.sprite);
  if (def === Kun) {
    assert.ok(bar.offer && bar.hp === 0);
    assert.deepEqual(bar.damage, {});
  } else {
    const boss = w.bossE;
    assert.equal(bar.hp, boss.maxHp);
    assert.deepEqual(Object.keys(bar.damage), ['blue'], bar.name);
    // 塔链按总血量向上取整，其他目标按比例直接显示。
    const actual = boss.maxHp - boss.hp;
    assert.ok(actual > 0 && Math.abs(bar.damage.blue - actual) < (def === Pagoda && phase === 1 ? 1 : .01), bar.name);
    assert.ok(Math.abs(bar.damage.blue + bar.remaining - bar.hp) < .01, bar.name);
  }
  console.log(bar.name, bar.damage, bar.remaining, '/', bar.hp);
  if (def === Kun) continue;

  // 超时后雷公直接退场，其余测试段需停火补救。先等一秒，再逐一射穿剩余目标。
  const boss = w.bossE;
  if (def === Serpent) {
    // 同帧雷弧先打穿一行，追踪矢还在命中已经归零的名签。不能透支下一行。
    const [upper,lower] = boss.data.paperBattle.register.rows.map(r=>r.part);
    const expected=lower.hp;
    w.damage(upper,9000,upper.x,upper.y,true,'purple');
    w.damage(upper,9000,upper.x,upper.y,true,'missile');
    assert.equal(upper.hp,0,'追击让已除名的签纸出现负血量');
    w.journal.save();
    const sameFrame=readCombatLogs().runs[0].bars.at(-1);
    assert.equal(sameFrame.remaining,expected,'暂停读到了上一帧的血量');
    assert.equal(sameFrame.damage.missile,undefined);
    assert.ok(Math.abs(sameFrame.damage.blue+sameFrame.damage.purple-upper.maxHp)<.01);
    w.tick(1/60);
    assert.equal(boss.hp,expected,'一笔划掉了另一张名签的血量');
    assert.equal(boss.data.paperBattle.register.left,1);
  }
  for (let i = 0; i < 3000 && w.bossPhaseLimit; i++) w.tick(1/60);
  for (let i = 0; i < 60; i++) w.tick(1/60);
  w.journal.save();
  const first = () => readCombatLogs().runs[0].bars[0];
  const timed = first();
  assert.equal(timed.result, 'survived', bar.name);
  if (def === Leigong) {
    assert.equal(timed.recovery, undefined);
    continue;
  }
  assert.deepEqual(timed.recovery, { inputSeconds:1, result:'active' }, bar.name);
  for (let i = 0; i < 180 && boss.data.phase === phase; i++) {
    const parts = boss.data.combatTargets ?? boss.data.paperBattle?.register?.rows.map(r => r.part);
    const next = parts?.find(p => !p.dead && p.hp > 0);
    if (next && def === Peng) Object.assign(w.player, { x:next.x, y:next.y + 100 });
    if (next && !next.invulnerable) w.damage(next, 10000, next.x, next.y, true, 'blue');
    w.tick(1/60);
  }
  w.journal.save();
  const completed = first();
  assert.equal(completed.recovery.result, 'completed', bar.name);
  assert.ok(completed.recovery.inputSeconds > 1, bar.name);
  assert.deepEqual(completed, { ...timed, recovery:completed.recovery }, bar.name + ' 补救改写了限时内的结果');
  console.log('  补救完成', completed.recovery.inputSeconds, '秒');
}

// 双边部件不直接显示为主血量。未打断前只记录直击，打断后本体只扣一次。
// 保留各来源对部件造成的实际损伤，末击的溢出不能算给援雷。
for (const [def,phase,kind] of [[Leigong,1,'hammer'],[Kun,1,'eye'],[Kun,2,'fin'],[Peng,1,'wing']]) {
  const input={device:'keyboard',axisX:0,axisY:0,down:()=>false,weaponPick:()=>null,pressed:()=>false,consume:()=>{}};
  const w=new World(renderer,quiet,quiet,input);
  w.setDifficulty('normal');
  w.newGame();
  w.resetStage();
  Object.assign(w.player,{x:450,y:1040,entering:0,invuln:999,autoFire:false});
  w.journal.start('演武');
  w.root.run(w.boss(def,450,-100,{warning:false,startPhase:phase,music:false}));
  const pair=()=>w.bossE?.children.filter(e=>e.data.bodyPhase===kind && !e.dead && !e.invulnerable) ?? [];
  for(let i=0;i<1600 && !(w.bossPhaseLimit && pair().length===2);i++) w.tick(1/60);
  const boss=w.bossE,[left,right]=pair();
  assert.ok(left && right,kind+' 缺少部件');
  const log=()=>{
    w.journal.save();
    return readCombatLogs().runs[0].bars.at(-1);
  };
  const deal=(p,n,source,hit)=>w.damage(p,n,p.x,p.y,true,source,hit);
  if(!boss.invulnerable) deal(boss,5,'red');
  const hp=boss.hp;
  const intact=left.hp;
  deal(left,13,'ink');
  const remaining=left.hp;
  assert.equal(log().damage.disarm,undefined,kind+' 提前结算拆件伤害');
  deal(left,3000,'ink','relief');
  const after=log();
  assert.equal(after.damage.mechanism,undefined);
  assert.ok(Math.abs(after.damage.disarm-(hp-boss.hp))<.01);
  const event=after.events.find(e=>e.label.includes('部件受伤'));
  assert.ok(event?.label.includes('笔墨 '+Number((intact-remaining).toFixed(2))) && event.label.includes('援雷 '+Number(remaining.toFixed(2))),JSON.stringify(event));
  deal(right,3000,'blue');
  const end=log();
  assert.equal(end.events.filter(e=>e.label.includes('部件受伤')).length,2);
  assert.ok(Math.abs(end.damage.disarm-hp)<.01 && end.remaining===0,kind+' 拆件直接扣血重复或漏记');
  assert.ok(Math.abs(end.hp-Object.values(end.damage).reduce((n,v)=>n+v,0))<.01);
  console.log(end.name,end.damage,event.label);
}

// 铜雀通过 World.damage 反噬，不能重复加上 breakPart 的差值。翼炮可跨段，尾刀不计溢伤。
for (const [phase,label] of [[1,'左翼炮'],[2,'供墨桩'],[4,'剑柄'],[5,'锁扣']]) {
  const input = {device:'keyboard',axisX:0,axisY:0,down:()=>false,weaponPick:()=>null,pressed:()=>false,consume:()=>{}};
  const w = new World(renderer,quiet,quiet,input);
  w.setDifficulty('normal');
  w.newGame();
  w.resetStage();
  Object.assign(w.player,{x:450,y:1040,entering:0,invuln:999,autoFire:false});
  w.journal.start('演武');
  w.root.run(w.boss(Sparrow,450,-100,{warning:false,startPhase:phase,music:false}));
  const find = () => w.bossE?.children.find(p=>p.data.weakLabel===label && !p.dead && !p.invulnerable);
  for(let i=0;i<500 && !(find() && w.bossPhaseLimit);i++) w.tick(1/60);
  const part=find(),boss=w.bossE;
  assert.ok(part && boss.data.phase===phase,label);
  const hit=(e,v,s)=>w.damage(e,v,e.x,e.y,true,'ink',s);
  hit(part,9,'ink');
  assert.equal(boss.hp,boss.maxHp);
  if(phase===1)hit(boss,boss.hp-4,'counter');
  const before=boss.hp;
  hit(part,3000,'missile');
  w.journal.save();
  const bar=readCombatLogs().runs[0].bars.at(-1);
  const paid=before-boss.hp;
  assert.ok(paid>0 && Math.abs(paid-bar.damage.disarm)<.01,label);
  assert.equal(bar.damage.missile,undefined);
  assert.ok(Math.abs(bar.hp-bar.remaining-Object.values(bar.damage).reduce((n,v)=>n+v,0))<.01);
  const trace=bar.events.find(e=>e.label.includes('拆掉'+label));
  assert.ok(trace && trace.label.includes('部件受伤 笔墨 9、追踪矢 '),label);
  if (phase===1)assert.ok(trace.label.includes('本体扣 4 ·') && !bar.remaining);
  console.log(bar.name,bar.damage,trace.label);
}
