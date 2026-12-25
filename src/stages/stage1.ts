// 晓山返笔。每段旧检查点两两合并，分四章，各六场。
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import type { StageDef } from './types';
import { Chariot, Convoy, Crane, Gunship, Hornet, Kite, Turret, Turtle } from './stage1_enemies';
import { ArrayDisc, BellBoat, bellRank, watchMountainBeams, BridgeBreaker, DartSkater, InkOtter, InkSnail, LanternFox, MountainApe, SealBee, ShieldKite, Swallow, SwordShuttle } from './stage1_extra';
import { Serpent, Sparrow } from './stage1_boss';
import { armoredConvoy } from './stage1_convoy';
import { carryStone, shieldPass } from './stage1_stone';
import { stage1Checkpoint } from './checkpoints';
import { resetDialogue, sayEncounter, sayLine } from './dialogue1';

const CHAPTERS = ['断桥救人', '铜道断供', '纸龙证词', '铜雀返光'];
type Wave = [number, 'gate' | 'relay' | 'rank' | 'cross' | 'tow' | 'fan' | 'pincer' | 'sweep' | 'hoist' | 'shield', EnemyDef, EnemyDef, EnemyDef];

// 普通遭遇留出侧翼，重甲只在成排刹停时并肩。增援与领队共用路线，方便提前落笔。
const waves: Wave[][] = [
  [
    [6, 'gate', Turret, Hornet, Hornet],
    [6, 'rank', Convoy, Convoy, Convoy],
    [6, 'pincer', ShieldKite, Swallow, Hornet],
    [7, 'sweep', Kite, Hornet, DartSkater],
    [6, 'fan', InkSnail, InkOtter, Swallow],
    [6, 'relay', Turret, Hornet, Crane],
  ],
  [
    [7, 'pincer', Turtle, Hornet, DartSkater],
    [6, 'sweep', InkSnail, InkOtter, Hornet],
    [7, 'sweep', Gunship, DartSkater, Hornet],
    [6, 'hoist', MountainApe, Hornet, Swallow],
    [8, 'shield', ShieldKite, Swallow, SwordShuttle],
    [7, 'sweep', Chariot, Hornet, DartSkater],
  ],
  [
    [6, 'fan', ArrayDisc, Hornet, Swallow],
    [8, 'sweep', LanternFox, DartSkater, Hornet],
    [7, 'pincer', SealBee, Hornet, SwordShuttle],
    [8, 'rank', Convoy, Convoy, Convoy],
    [7, 'cross', Kite, Hornet, Swallow],
    [8, 'pincer', ArrayDisc, DartSkater, Hornet],
  ],
  [
    [11, 'sweep', BellBoat, Hornet, Swallow],
    [7, 'pincer', ShieldKite, SwordShuttle, Hornet],
    [8, 'fan', BridgeBreaker, DartSkater, Hornet],
    [7, 'tow', Turret, Swallow, SwordShuttle],
    [8, 'sweep', Chariot, Hornet, Crane],
    [7, 'pincer', BridgeBreaker, Swallow, Hornet],
  ],
];
export const STAGE1_ENCOUNTERS = waves.flatMap((chapterWaves, chapter) =>
  chapterWaves.map(([bodies, formation, leader, main, escort]) => ({ chapter, bodies, formation, leader, main, escort })));
const enemyTypes = [...new Set(STAGE1_ENCOUNTERS.flatMap(w =>
  [w.leader, w.main, w.escort].map(def => def.name ?? def.sprite.replace(/^e_/, ''))))];

// 第一章试用新笔法，第三章重甲车队露出车轴。
function* convoy(g: G, index: number, count: number): Co {
  const columns = Math.ceil(count / 2);
  if (STAGE1_ENCOUNTERS[index].chapter > 0) return yield* armoredConvoy(g, index, count);
  for (const rear of [false, true]) {
    const size = rear ? count - columns : columns;
    for (let lane = 0; lane < size; lane++) {
      const x = 450 + (lane - (columns - 1) / 2) * 152;
      g.spawn(Convoy, x, -76, e => {
        e.data.contentRole = 'normal';
        e.data.encounter = index;
        e.data.weakWeapon = 'red';
        e.data.cue = 'firstArt';
        e.data.rear = rear;
        if (rear) {
          e.hp = e.maxHp = 36;
          e.scaleX = e.scaleY = .8;
        }
      });
    }
    if (!rear) yield* g.wait(2.05);
  }
}

// 供墨盘贴着山道横移。击破后紫线断开，两门炮立刻哑火。
const Supply: EnemyDef = {
  sprite: 'e_arraydisc', hp: 80, score: 500, noCollide: true, drops: 'ink',
  *ai(e) {
    yield* e.moveTo(700, 295, .85);
    yield* e.moveTo(130, 455, 3.7, 'inOutQuad');
    e.vx = -240;
    e.vy = 65;
  },
  onDeath(node, g) {
    g.clearBullets(true);
    g.fx.shockwave(node.x, node.y, 340, 7, .5);
    for (const gun of g.liveEnemies()) if (gun.data.linkTo === node.id) {
      gun.data.disabled = true;
      gun.data.weakWeapon = undefined;
      gun.alpha = .45;
      g.fx.burst(gun.x, gun.y, 14, 100, [.25, 1, 1.4]);
    }
  },
};

// 第一次见到供墨盘就能看到桥工回援。铜雀关前，每名上岸的桥工再各拖走一门炮。
function* towGuns(g: G, guns: Enemy[]): Co {
  const boat = g.spawn({ sprite: 's2_rescueboat', anim: 7, hp: 1, invulnerable: true, noCollide: true }, -100, 595, e => {
    e.data.contentRole = 'prop';
    e.data.decorative = true;
    e.data.towing = true;
    e.glow = 2;
  });
  if (guns.length > 1) g.say('工头', '得意', '小满，看绳子！我们来拖炮！', 2.6);
  const targets = guns.slice(0, g.rescued);
  for (const gun of targets) {
    gun.data.linkTo = boat.id;
    gun.data.weakWeapon = 'blue';
  }
  yield* boat.moveTo(150, 565, .75);
  for (const gun of targets) gun.data.disabled = true;
  for (const gun of targets) {
    if (gun.dead) continue;
    g.sfx('plank', { pan: (gun.x - 450) / 500 });
    boat.run(boat.moveBy(-16, 10, .25));
    yield* gun.moveTo(boat.x + 85, boat.y - 35, .4, 'inQuad');
    if (!gun.dead) g.damage(gun, gun.maxHp, gun.x, gun.y, false, 'ink');
  }
  g.drop('ink', boat.x, boat.y);
  yield* boat.moveTo(-130, 715, .7, 'inQuad');
  g.remove(boat);
}

// 第一笔可略过。击碎双炮后，来弹化金，火力补给落到机头前。
function* breakGate(g: G, guns: Enemy[]): Co {
  yield* g.until(() => guns.every(e => e.dead), 5);
  // 吞桥兽入场清掉的炮台不计击破。
  if (guns.some(e => e.hp > 0)) return;
  g.clearBullets(true);
  g.drop('p', g.player.x, g.player.y - 72);
  g.fx.shockwave(450, guns[0].y, 284, 10, .42);
}

function* formationWave(g: G, index: number, count: number, supply?: Enemy): Co {
  const { chapter, formation, leader, main, escort } = STAGE1_ENCOUNTERS[index];
  const gate = formation === 'gate';
  // 收掉阵盘的慢弹。灯狐接管这一队的射击，玩家能从灯线上看清要先打谁。
  if (leader === LanternFox) g.clearBullets(false);
  // 侧路的领队从火力线外切入。玩家可诱导它走另一边，提前横移迎击。
  const flank = g.player.x < 450 ? 1 : g.player.x > 450 ? -1 : index % 2 ? 1 : -1;
  let snail: Enemy | undefined;
  const guns: Enemy[] = [];
  const front = formation === 'tow' ? 3 : leader === Turret || formation === 'cross' ? 2 : 1;
  for (let i = 0; i < count; i++) {
    const j = i - front;
    // 盾翼后每对只跟一艘剑梭，左右交替点名，避免三道预警同时追着机心。
    const isEscort = main === SwordShuttle ? j % 4 === 1 || j % 4 === 2 : j % 3 === 1;
    const def = j < 0 ? leader : isEscort ? escort : main;
    const side = (j < 0 ? i : j) % 2 ? -1 : 1;
    const row = Math.floor(j / 2) % 4;
    let x = 450;
    if (def === Turret) x -= i < 2 ? side * (gate ? 175 : 265) : 0;
    else if (j < 0) {
      if (def === InkSnail || def === LanternFox) x += flank * 305;
      if (def === Chariot || def === ArrayDisc) x += flank * 175;
      if (def === ShieldKite) x += flank * 258;
      if (def === SealBee || def === Turtle) x += flank * 140;
      if (def === BridgeBreaker) x += (formation === 'fan' ? -1 : 1) * 210;
    } else {
      // 飞燕穿过两只墨獭之间，下一对墨獭沿扇形向外展开。
      if (def === InkOtter && formation === 'fan') x += (j % 3 ? 1 : -1) * (115 + 120 * Math.floor(j / 3));
      else if (formation === 'sweep') x = 120 + ((index % 2 ? j : 6 - j % 7) % 7) * 110;
      else if (formation === 'pincer') x -= side * (315 - row * 65);
      else x -= side * (90 + row * 72);
    }
    const dir = formation === 'cross' ? side : index % 2 ? 1 : -1;
    const entryX = def === Kite ? (dir === 1 ? -60 : 960) : def === Gunship ? -90 : x;
    const towerY = gate ? 258 : formation === 'tow' && i < 2 ? 235 : 100;
    const y = def === Kite ? 245 + i * 145 : def === Turret ? towerY : -55;
    const enemy = g.spawn(def, entryX, y, e => {
      e.data.contentRole = 'normal';
      e.data.encounter = index;
      e.data.slot = [x, 190 + Math.abs(x - 450) * .4];
      e.data.dir = dir;
      e.data.cross = formation === 'cross';
      e.data.angle = Math.PI / 2 - side * (formation === 'pincer' ? .5 : .14);
      e.data.turn = side;
      e.data.fireAt = .85;
      if (leader === LanternFox && j >= 0) e.data.fire = false;
      // 铜道起，夹击与扇阵的飞蜂能翻身，横扫仍可一路扫掉。灯狐的僚机只听灯令。
      if (chapter > 0 && leader !== LanternFox) {
        if (def === Hornet && (formation === 'pincer' || formation === 'fan')) e.data.bank = true;
        if (def === Swallow && formation !== 'tow') e.data.bank = true;
        if (def === DartSkater) e.data.windup = true;
      }
      e.data.volleys = 1;
      if (def === Chariot) e.data.crossfire = escort === Crane;
      if (def === InkSnail) e.data.sweep = formation === 'sweep';
      if (def === InkOtter) e.data.snail = snail;
      if (def === ArrayDisc) e.data.pincer = formation === 'pincer';
      e.data.weakWeapon = def === Crane || def === Kite ? 'purple' : def === Turtle || def === Chariot || def === Turret ? 'red' : 'blue';
      if (def === Turret && supply) {
        e.data.linkTo = supply.id;
        e.data.delay = .65;
        e.data.weakWeapon = 'purple';
      }
      if (def === Turret && formation === 'tow') e.hp = e.maxHp = 145;
      if (def === Turret && gate) {
        e.data.cue = 'gate';
        e.data.brushRadius = 56;
        e.data.delay = .65;
        e.scaleX = e.scaleY = 1.35;
      }
    });
    if (def === InkSnail) snail = enemy;
    if (def === Turret) guns.push(enemy);
    if (def === SwordShuttle || def === ArrayDisc || def === BridgeBreaker) g.fork(watchMountainBeams(enemy));
    if (i + 1 < front) continue;
    if (gate && i + 1 === front) g.fork(breakGate(g, guns));
    if (i + 1 === front && g.rescued) {
      if (supply) g.fork(towGuns(g, [guns[0]]));
      else if (formation === 'tow') g.fork(towGuns(g, guns));
    }
    // 第一盏灯点亮前，两架僚机就位。断灯后仍能清掉未散开的后队。
    if (leader === LanternFox && j < 1) continue;
    const regroup = j === Math.floor((count - front) / 2) - 1;
    if (i + 1 < count) {
      // 夹击时两翼几乎同时到场，给下一对留出转身的空当。
      const paired = formation === 'pincer' || formation === 'cross';
      const gap = paired ? (j % 2 === 0 ? .1 : .65) : gate ? .72 : formation === 'sweep' ? .33 : .4;
      yield* g.wait(regroup && (!paired || j % 2 === 1) ? 1.05 : gap);
    }
  }
}

export function* mountainEncounter(g: G, index: number): Co {
  const { bodies, formation, leader, main, escort } = STAGE1_ENCOUNTERS[index];
  const count = Math.round(bodies * g.difficulty.enemyCount);
  const start = g.t;
  const gate = formation === 'gate';
  const supply = formation === 'relay' ? g.spawn(Supply, 810, -45, e => {
    e.data.contentRole = 'prop';
    e.data.weakWeapon = 'purple';
    e.data.weakLabel = '供墨盘';
    e.scaleX = e.scaleY = 1.4;
    e.glow = 2;
  }) : undefined;
  if (formation === 'rank') yield* convoy(g, index, count);
  else if (leader === BellBoat) yield* bellRank(g, index, count, main, escort);
  else yield* formationWave(g, index, count, supply);
  // 给慢弹留出躲避空间。残兵及时撤走，避免旧炮跨场偷袭，清得快则直接推进。
  yield* g.until(() => !g.liveEnemies().some(e => e.data.encounter === index && (!supply || !e.data.disabled)),
    Math.max(0, (gate ? 5 : 6.25) - (g.t - start)));
  if (supply) g.remove(supply);
  if (gate) return; // 吞桥兽登场时自行清场。
  // 供墨机关登场前收起残留的墨珠和护卫弹，避免在瞄准新机关时从下方追上来。
  if (leader === InkSnail) g.clearBullets(false);
  const tail = g.liveEnemies().filter(e => e.data.encounter === index || e.parent?.data.encounter === index);
  if (tail.length) {
    for (const e of tail) {
      e.scope.cancel();
      e.data.decorative = true;
      g.fork(e.tween('alpha', 0, .34));
    }
    yield* g.wait(.34);
    for (const e of tail) g.remove(e);
  }
}

function* growth(g: G, slot: number): Co {
  g.player.ink = 1;
  yield* g.growthChoice(slot);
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
    sayLine(g,'M1-0-00');
    g.music('raid', .45);
    yield* g.bridgeRaid();
    g.music('stage1', 1.5);
  }
  yield* growth(g, 1);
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
      yield* g.wait(.78);
    }
    let index = 0;
    let stone: Enemy | undefined;
    for (let chapter = 0; chapter < waves.length; chapter++) {
      g.bg(0, [.08, .28, .52, .8][chapter], 5);
      g.bg(1, [.8, .6, .42, .2][chapter], 5);
      g.bg(2, [.45, .55, .65, .95][chapter], 5);
      for (let round = 0; round < waves[chapter].length; round++, index++) {
        if (g.checkpoint(stage1Checkpoint(index * 2)) || g.checkpoint(stage1Checkpoint(index * 2 + 1))) {
          if (index > 0) sayEncounter(g, chapter, round);
          const wave = STAGE1_ENCOUNTERS[index];
          if (wave.formation === 'hoist') stone = yield* carryStone(g, index, wave);
          else if (wave.formation === 'shield') {
            yield* shieldPass(g, index, wave, stone);
            stone = undefined;
          } else yield* mountainEncounter(g, index);
        }
        if (index === 0) yield* saveWorkers(g);
        if (g.seekingCheckpoint) continue;
        if (round === 2 && (chapter === 1 || chapter === 2)) yield* growth(g, chapter + 1);
        if (round === 3 && chapter % 2 === 0) g.drop(g.player.missile < 2 ? 'missile' : 'medal', chapter === 0 ? 300 : 600, 500);
        // 关口和护桥都能拿火力，漏拾后在队中和队尾各有一次补给机会。
        if (round === 2) g.drop(g.player.power < chapter + 3 ? 'weapon' : 'medal', 450, 520);
      }
      if (!g.seekingCheckpoint) {
        g.clearBullets();
        g.drop(g.player.power < chapter + 3 ? 'p' : 'medal', 450, 480);
        g.player.ink = Math.max(g.player.ink, .75);
      }
      if (chapter === 2) {
        if (g.checkpoint('SERPENT')) {
          // 从头打时先响画中龙的心跳。分段起练等钩船、查封或失控直接奏自己的乐段。
          const startPhase = g.testBossPhase('SERPENT');
          if ((startPhase ?? 1) === 1) g.music('paper-sleep', .46);
          yield* g.boss(Serpent, 450, -100, { warning: false, music: false, startPhase });
        }
        // 直接跳到纸龙之后的，也从这一首接。
        g.music('stage1b', 1.4);
      }
      if (!g.seekingCheckpoint) yield* g.milestone(CHAPTERS[chapter]);
    }
    if (g.checkpoint('SPARROW')) {
      g.scrollSpeed(30, 3);
      yield* g.boss(Sparrow, 450, -230, { warning: false, music: false, startPhase: g.testBossPhase('SPARROW') });
    }
    g.scrollSpeed(60, .72);
    yield* g.wait(.72);
  },
};
