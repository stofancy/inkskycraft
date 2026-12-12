// 晓山返笔。每段旧检查点两两合并，分四章，各六场。
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import type { StageDef } from './types';
import { Chariot, Crane, Hornet, Kite, Turret, Turtle } from './stage1_enemies';
import { ArrayDisc, BellBoat, BridgeBreaker, DartSkater, InkOtter, InkSnail, LanternFox, MountainApe, SealBee, ShieldKite, Swallow, SwordShuttle } from './stage1_extra';
import { Serpent, Sparrow } from './stage1_boss';
import { stage1Checkpoint } from './checkpoints';
import { resetDialogue, sayEncounter, sayLine } from './dialogue1';

const CHAPTERS = ['断桥救人', '铜道断供', '纸龙证词', '铜雀返光'];
type Wave = [number, 'gate' | 'relay' | 'fan' | 'pincer' | 'sweep', EnemyDef, EnemyDef, EnemyDef];

// 一场只保留一个主目标。重甲、指挥机和阵盘只占领队位，增援分两批进场。
const waves: Wave[][] = [
  [
    [6, 'gate', Turret, Hornet, Hornet],
    [10, 'fan', SealBee, Hornet, Crane],
    [10, 'pincer', ShieldKite, Swallow, Hornet],
    [10, 'sweep', Kite, Hornet, DartSkater],
    [10, 'fan', InkSnail, InkOtter, Swallow],
    [10, 'relay', Turret, Hornet, Crane],
  ],
  [
    [11, 'pincer', Turtle, Hornet, DartSkater],
    [11, 'sweep', InkSnail, InkOtter, Hornet],
    [11, 'relay', Turret, DartSkater, Hornet],
    [11, 'fan', MountainApe, Hornet, Swallow],
    [11, 'pincer', ShieldKite, Swallow, SwordShuttle],
    [12, 'sweep', Chariot, Hornet, DartSkater],
  ],
  [
    [11, 'fan', ArrayDisc, Hornet, Swallow],
    [11, 'sweep', LanternFox, DartSkater, Hornet],
    [11, 'pincer', Kite, SwordShuttle, Hornet],
    [11, 'fan', SealBee, Swallow, Crane],
    [12, 'relay', Turret, Hornet, SwordShuttle],
    [12, 'pincer', ArrayDisc, DartSkater, Hornet],
  ],
  [
    [11, 'sweep', BellBoat, Hornet, Swallow],
    [12, 'pincer', ShieldKite, SwordShuttle, Hornet],
    [12, 'fan', BridgeBreaker, DartSkater, Hornet],
    [12, 'relay', Turret, Swallow, SwordShuttle],
    [12, 'sweep', Chariot, Hornet, Crane],
    [12, 'pincer', BridgeBreaker, Swallow, Hornet],
  ],
];
export const STAGE1_ENCOUNTERS = waves.flatMap((chapterWaves, chapter) =>
  chapterWaves.map(([bodies, formation, leader, main, escort]) => ({ chapter, bodies, formation, leader, main, escort })));
const enemyTypes = [...new Set(STAGE1_ENCOUNTERS.flatMap(w =>
  [w.leader, w.main, w.escort].map(def => def.name ?? def.sprite.replace(/^e_/, ''))))];

// 击破供墨盘，连到它的两门炮当场熄火。计时结束移走供墨盘没有击破奖励。
function supplyNode(g: G, guns: Enemy[]): Enemy {
  return g.spawn({
    sprite: 'e_arraydisc', hp: 55, score: 500, noCollide: true, drops: 'ink',
    onDeath(node) {
      g.fx.shockwave(node.x, node.y, 340, 7, .5);
      for (const gun of guns) if (!gun.dead) {
        gun.data.disabled = true;
        gun.data.weakWeapon = gun.data.weakLabel = undefined;
        gun.alpha = .45;
        g.fx.burst(gun.x, gun.y, 14, 100, [.25, 1, 1.4]);
      }
    },
  }, 450, 285, n => {
    n.data.contentRole = 'prop';
    n.data.weakWeapon = 'purple';
    n.data.weakLabel = '供墨盘 · 断供停火';
    n.glow = 2;
  });
}

function* encounter(g: G, index: number): Co {
  const { bodies, formation, leader, main, escort } = STAGE1_ENCOUNTERS[index];
  const count = Math.round(bodies * g.difficulty.enemyCount);
  const start = g.t;
  const gate = formation === 'gate';
  const guns: Enemy[] = [];
  const supply = formation === 'relay' ? supplyNode(g, guns) : undefined;
  const front = leader === Turret ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const j = i - front;
    const def = j < 0 ? leader : j % 3 === 1 ? escort : main;
    const side = (j < 0 ? i : j) % 2 ? -1 : 1;
    const row = Math.floor(j / 2) % 4;
    let x = 450;
    if (def === Turret) x -= side * (gate ? 175 : 265);
    else if (j >= 0) {
      if (formation === 'sweep') x = 120 + ((index % 2 ? j : 6 - j % 7) % 7) * 110;
      else if (formation === 'pincer') x -= side * (315 - row * 65);
      else x -= side * (90 + row * 72);
    }
    const entryX = def === Kite ? (index % 2 ? -60 : 960) : x;
    const y = def === Kite ? 245 : def === Turret ? 100 : -55;
    const enemy = g.spawn(def, entryX, y, e => {
      e.data.contentRole = 'normal';
      e.data.encounter = index;
      e.data.slot = [x, 190 + Math.abs(x - 450) * .4];
      e.data.dir = index % 2 ? 1 : -1;
      e.data.angle = Math.PI / 2 - side * (formation === 'pincer' ? .5 : .14);
      e.data.turn = side;
      e.data.fireAt = .85;
      e.data.volleys = 1;
      e.data.hold = 5;
      e.data.weakWeapon = def === Crane || def === Kite ? 'purple' : def === Turtle || def === Chariot || def === Turret ? 'red' : 'blue';
      if (def === Turret && supply) e.data.linkTo = supply.id;
    });
    if (def === Turret) guns.push(enemy);
    if (i + 1 < front) continue;
    const regroup = j === Math.floor((count - front) / 2) - 1;
    yield* g.wait(regroup ? 1.15 : gate ? .72 : formation === 'sweep' ? .33 : .4);
  }
  yield* g.until(() => !g.liveEnemies().some(e => e.data.encounter === index),
    Math.max(0, (gate ? 5 : 8.5) - (g.t - start)));
  if (supply && !supply.dead) g.remove(supply);
  for (const gun of guns) if (!gun.dead) gun.data.disabled = true;
}

function* saveWorkers(g: G): Co {
  if (g.seekingCheckpoint && g.checkpoint('BRUSH')) {
    yield* g.rescue('cut');
    yield* g.rescue('seal');
    yield* g.rescue('bridge');
  } else if (g.seekingCheckpoint && g.checkpoint('BRIDGE')) {
    yield* g.rescue('bridge');
  } else {
    if (!g.checkpoint('RAID')) return;
    g.music('raid', .45);
    yield* g.bridgeRaid();
    g.music('stage1', 1.5);
  }
  yield* g.growthChoice(1);
}

export const STAGE1: StageDef = {
  index: 1, title: '第一幕 · 晓山返笔', subtitle: 'RETURN TO DAWN', name: '晓山返笔', bg: 'stage1', music: 'stage1',
  content: { baselineBodies: 131, normalBodies: STAGE1_ENCOUNTERS.reduce((sum, w) => sum + w.bodies, 0),
    baselineTypes: 6, enemyTypes, encounters: STAGE1_ENCOUNTERS.length, chapters: CHAPTERS },
  *script(g: G) {
    resetDialogue();
    if (!g.seekingCheckpoint) {
      g.card(this.title, this.subtitle);
      g.bg(2, .45, 3);
      yield* g.wait(1.65);
    }
    let index = 0;
    for (let chapter = 0; chapter < waves.length; chapter++) {
      g.bg(0, [.08, .28, .52, .8][chapter], 5);
      g.bg(1, [.8, .6, .42, .2][chapter], 5);
      g.bg(2, [.45, .55, .65, .95][chapter], 5);
      for (let round = 0; round < waves[chapter].length; round++, index++) {
        if (g.checkpoint(stage1Checkpoint(index * 2)) || g.checkpoint(stage1Checkpoint(index * 2 + 1))) {
          sayEncounter(g, chapter, round);
          yield* encounter(g, index);
        }
        if (index === 0) yield* saveWorkers(g);
        if (g.seekingCheckpoint) continue;
        if (round === 2 && (chapter === 1 || chapter === 2)) yield* g.growthChoice(chapter + 1);
        if (round === 1 || round === 3) g.drop('missile', round === 1 ? 300 : 600, 500);
        if (round === 2) g.drop('weapon', 450, 520);
      }
      if (!g.seekingCheckpoint) {
        yield* g.waitClear(4);
        // 仍在盘旋的残兵随本段退场，避免休整后或纸龙开场时从背后开火。
        for (const e of g.liveEnemies()) if (!e.parent && e.data.contentRole === 'normal') g.remove(e);
        g.clearBullets();
        g.drop('p', 450, 480);
        g.player.ink = Math.max(g.player.ink, .75);
      }
      if (chapter === 2 && g.checkpoint('SERPENT')) {
        yield* g.boss(Serpent, 450, -100, { warning: false, music: false, startPhase: g.testBossPhase('SERPENT') });
      }
      if (!g.seekingCheckpoint) yield* g.milestone(CHAPTERS[chapter]);
    }
    if (g.checkpoint('SPARROW')) {
      g.scrollSpeed(30, 3);
      yield* g.boss(Sparrow, 450, -230, { subtitle: '守晨 · 解甲返光', startPhase: g.testBossPhase('SPARROW') });
    }
    sayLine(g, 'M1-END');
    g.bg(0, 0, 3);
    g.bg(2, 1, 3);
    g.scrollSpeed(60, 3);
    yield* g.wait(3);
  },
};
