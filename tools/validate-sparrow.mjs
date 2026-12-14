// node tools/validate-sparrow.mjs。固定对胸输出比较破招收益，双扣另测实际受击。无绘制和像素掩模。
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });
const entry = 'sparrowProbe';
const { module: { World, Sparrow, ALL_SPRITES } } = await runnerImport(entry, {
  configFile: false, plugins: [{
    name: entry, resolveId: id => id === entry ? entry : null,
    load: id => id === entry ? `
      export { World } from '/src/game/world.ts';
      export { Sparrow } from '/src/stages/stage1_boss.ts';
      export { ALL_SPRITES } from '/src/art/index.ts';
    ` : null,
  }],
});
const sprites = new Map(ALL_SPRITES.map(s => [s.id, s]));
const quiet = new Proxy({}, { get: () => () => {} });
const renderer = new Proxy({
  atlas: { get: id => ({ id, radius: 0, anchors: {}, ...sprites.get(id), frames: [{}], maskR: 0 }) },
  bgParams: Array.from({ length: 4 }, () => [0, 0, 0, 0]), post: { shake: [0, 0], waves: [] },
}, { get: (o, k) => o[k] ?? quiet });
const input = { device: 'keyboard', axisX: 0, axisY: 0, down: () => false, pressed: () => false, consume: () => false, weaponPick: () => null };

function start(phase, counter, armor) {
  const w = new World(renderer, quiet, quiet, { ...input });
  w.setDifficulty('normal');
  w.newGame();
  w.resetStage();
  w.currentCheckpoint = 'SPARROW';
  if (phase === 2 && counter) w.recordRescue(3);
  if (armor) w.chapterPath.cloudShip = { armor, release: 'free' };
  Object.assign(w.player, { x: 450, y: 925, entering: 0, invuln: 999, autoFire: false, ink: 1 });
  w.root.run(w.boss(Sparrow, 450, -230, { warning: false, startPhase: phase, music: false }));
  return w;
}

function run(phase, dps, counter = false, armor = 0) {
  const w = start(phase, counter, armor);
  let frames = 0, hp = 1, wasOpen = false, opened = false, waves = 0;
  // 最长的尾剑横江有 44 秒，停火组需要等完整时限和换招。
  for (let i = 0; i < 55 * 60; i++) {
    w.tick(1 / 60);
    const b = w.bossE;
    if (!w.bossPhaseLimit || w.activeBossPhase !== phase) {
      if (!frames) continue;
      if (b.data.phaseCursor === phase) assert.equal(b.data.shotArmor, undefined);
      if (counter && dps) assert(opened, '破招没露出红心');
      if (phase === 6 && !dps) assert(waves >= 2);
      return { time: frames / 60, hp };
    }
    frames++;
    if (phase === 6 && !dps && b.data.shotArmor > 1 && !wasOpen) {
      const beak = b.anchor('beak');
      const aim = w.aim(beak.x, beak.y);
      const fresh = w.bullets.list.filter(e => !e.dead && e.age < .7);
      assert(fresh.length > 2);
      assert.equal(fresh.filter(e => Math.abs(e.angle - aim) < .01).length,
        waves++ % 2 ? 0 : 2, '返光应交替瞄准旧机位和让出中缝');
    }
    wasOpen = b.data.shotArmor > 1;
    opened ||= wasOpen;
    if (counter) {
      // 部件按一次基础圈伤单独结算。诱撞与回援通过改变机位触发。
      if (frames === 70 && [1, 4, 5].includes(phase)) {
        for (const e of b.children) {
          if (e.invulnerable || (e.def.sprite === 'b_sparrow_wing') !== (phase === 1)) continue;
          w.damage(e, 160, e.x, e.y, true, 'ink');
        }
      }
      const sail = w.liveEnemies().find(e => e.data.cloudEscort)?.data.cloudEscort.counter;
      if (sail) w.player.x = sail.x;
      if (phase === 3) {
        const post = w.liveEnemies().find(e => e.def.sprite === 's2_node');
        if (post) w.player.x = post.data.weakWeapon === 'red' ? 450 : post.x;
      }
      if (phase === 6 && frames === 126) {
        // 在鸟喙下圈回飞出的两排紫弹，笔画不接触胸核。
        assert(w.brush.pointerDown(1, 220, 404));
        w.brush.pointerMove(1, 490, 404);
        w.brush.pointerMove(1, 490, 550);
        w.brush.pointerMove(1, 220, 550);
        w.brush.pointerMove(1, 220, 404, true);
        assert(w.riposte.count > 0);
      }
    }
    if (dps) w.damage(b, dps / 60, b.x, b.y, true, 'neutral');
    hp = b.hpFrac;
  }
  throw Error('守晨未完成第 ' + phase + ' 段');
}

for (let phase = 1; phase <= 6; phase++) {
  const steady = run(phase, 75), active = run(phase, 75, true), low = run(phase, 25, true);
  const timeout = run(phase, 0);
  console.log(phase, '持续射击、主动破招、低配破招、超时', [steady, active, low, timeout].map(s => s.time.toFixed(2)));
  assert(steady.hp === 0 && active.hp === 0 && low.hp === 0 && timeout.hp === 1);
  assert(active.time < steady.time && steady.time < timeout.time);
}
for (const [armor, hp] of [[0, .49], [49, .41], [50, .33]]) {
  assert(Math.abs(run(2, 0, true, armor).hp - hp) < 1e-6, '三人拆桩或余帆回击伤害异常');
}

// 普通难度停火，不开无敌。锁扣的开合、受击和清弹都走战斗逻辑。
function locksUntil(done, x = 450, y = 930) {
  const w = start(5);
  Object.assign(w.player, { x, y, invuln: 0 });
  for (let i = 0; i < 45 * 60; i++) {
    w.tick(1 / 60);
    if (!w.bossPhaseLimit || w.activeBossPhase !== 5) continue;
    if (done(w)) return w;
  }
  throw Error('双扣未进入预期状态');
}

function firstHit(x, y, dodge = false) {
  const w = locksUntil(w => {
    if (dodge) {
      const hint = w.bossE.data.weakLabel;
      const dx = (hint.includes('右') ? 540 : hint.includes('左') ? 360 : 450) - w.player.x;
      w.input.axisX = Math.abs(dx) > 4 ? Math.sign(dx) : 0;
    }
    return w.player.deathbombT || !w.player.alive || w.bossPhaseT >= w.bossPhaseLimit - 1 / 60;
  }, x, y);
  return w.player.deathbombT || !w.player.alive ? w.bossPhaseT : Infinity;
}
for (const y of [720, 930, 1050]) {
  assert(Number.isFinite(firstHit(450, y)), '双扣未解时中线始终无伤');
  assert.equal(firstHit(450, y, true), Infinity, '按提示换边仍受击');
}
const right = firstHit(540, 930);
assert(Number.isFinite(right) && right > firstHit(360, 930), '第二轮应换边封路');

const closed = w => w.bossE.children.filter(e => e.def.sealBreak && Math.abs(e.x - 450) < 5).length === 2;
for (const moment of [closed, w => w.bullets.list.length >= 2]) {
  const split = locksUntil(moment);
  const lock = split.bossE.children.find(e => e.def.sealBreak);
  split.damage(lock, lock.maxHp * 4, lock.x, lock.y, true, 'purple');
  for (let i = 0; i < 60; i++) {
    split.tick(1 / 60);
    assert(!split.bullets.list.length, '拆扣后仍有连发');
  }
}

const pair = locksUntil(closed);
assert(pair.brush.pointerDown(1, 365, 360));
pair.brush.pointerMove(1, 535, 360);
pair.brush.pointerMove(1, 535, 560);
pair.brush.pointerMove(1, 365, 560);
pair.brush.pointerMove(1, 365, 360, true);
pair.tick(1 / 60);
assert(pair.bossE.data.shotArmor > 1 && !pair.bullets.list.length, '一笔封双扣未露心');

// 先飞进青带再离开。充能应撤销，机位只在锁定瞬间采样，撞晕后下一次引雀换岸。
{
  const w=start(3);
  w.player.invuln=0;
  function until(done) {
    for(let i=0;i<460;i++){
      w.tick(1/60);
      assert.ok(w.player.alive && !w.player.deathbombT,'及时闪开仍遭遇激光');
      if(done())return;
    }
    throw Error('铜雀俯冲未进入下一拍');
  }
  for(const x of [235,665]){
    const find=()=>w.enemies.find(n=>!n.dead && n.data.cue==='divePost');
    until(()=>find()?.age>.75);
    const post=find(), b=w.bossE;
    assert.equal(post.x,x);
    assert.equal(post.data.reach,70);
    assert.ok(!w.lasers.some(l=>!l.dead),'引诱区不应显示为敌方激光');
    const edge=x+(x<450?70:-70);
    w.player.x=edge;
    until(()=>post.data.hold>.25);
    w.player.x=450;
    until(()=>!post.data.hold);
    assert.equal(post.data.diveBeam,undefined);
    w.player.x=edge;
    until(()=>post.data.diveBeam);
    const hp=b.hp;
    assert.equal(post.data.diveBeam.x,edge);
    assert.ok(w.lasers.includes(post.data.diveBeam));
    assert.ok(Math.abs(post.data.launchAt-w.t-post.data.diveBeam.o.warn)<.02);
    assert.equal(post.data.weakWeapon,'red');
    w.player.x=450;
    until(()=>post.dead);
    assert.ok(Math.abs(hp-b.hp-b.maxHp*.42)<.001,'诱撞应保留原有破甲收益');
    assert.ok(b.data.shotArmor>1 && post.data.cue===undefined);
  }
}
{
  const w=start(3);
  w.player.invuln=0;
  let post;
  for(let i=0;i<510&&!w.player.deathbombT;i++){
    w.tick(1/60);
    post??=w.enemies.find(n=>!n.dead && n.data.cue==='divePost');
  }
  assert.equal(post?.data.diveBeam?.x,450,'错过青带也应瞄准玩家的位置');
  assert.equal(post?.data.weakWeapon,'blue');
  assert.ok(w.player.deathbombT>0,'不动会撞上红线');
}
