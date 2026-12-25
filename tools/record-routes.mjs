// 同一幕，两种打法。用普通演武的默认装备，按键飞行，拖笔选择目标。
// node tools/record-routes.mjs 输出目录 [预览 URL] [--dry | --keyframes]
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, p = w.player, rec = window.recorder;
  const {key, marks, time} = rec;
  const scenes = [];
  const left = 'ArrowLeft', right = 'ArrowRight', up = 'ArrowUp', down = 'ArrowDown';
  function hold(code, start, end = start + 2) {
    if (f === start || f === end) key(code, f === start);
  }
  function stroke(start, steps, point) {
    if (f < start || f > start + steps) return;
    const [x, y] = point((f-start)/steps);
    if (f === start) {
      if (!w.brush.pointerDown(1,x,y)) throw Error('无法起笔 ' + time());
    } else w.brush.pointerMove(1,x,y,f === start + steps);
  }
  function circle(start, steps, x, y, r) {
    stroke(start,steps,u => [x+r*Math.sin(u*Math.PI*2), y-r*Math.cos(u*Math.PI*2)]);
  }

  // 以 60 Hz 计，片长取偶数。每对镜头从同一刻开始，让下一阵保留上一步的结果。
  const clips = [
    {name:'碎石补墨', chapter:1, checkpoint:'W19', frames:294, input() {
      hold(left,14,33);
      stroke(62,46,u => [356-61*u,237+207*u]);
      hold(right,161,180);
      hold(up,183,209);
      hold(left,239,262);
    }},
    {name:'击猿破盾', chapter:1, checkpoint:'W19', frames:236, input() {
      hold(left,14,46);
      circle(62,70,219,303,74);
      hold(right,155,184);
      hold(up,188,213);
    }},
    {name:'青灯避战', chapter:2, checkpoint:'W43', frames:460, input() {
      hold(left,48,80);
      hold(up,109,155);
      hold(left,173,190);
      hold(up,228,262);
      hold(right,297,316);
      hold(down,345,379);
    }},
    {name:'金灯夺印', chapter:2, checkpoint:'W43', frames:638, input() {
      hold(right,48,80);
      hold(up,109,147);
      // 先圈左岸网蛛，横斩牵回三印。
      circle(178,56,208,208,68);
      stroke(259,34,u => [95+227*u,186-14*u]);
      hold(right,310,336);
      hold(down,337,370);
      hold('Digit2',380);
      hold(left,386,409);
      hold(up,432,467);
      // 再圈右岸镜鱼，抢到上游自动收回余下三印。
      circle(458,48,692,208,68);
      hold(right,488,510);
      hold(up,510,591);
    }},
  ];

  let index = 0, f = -1, stats, route, rock, shield, leader;
  function start(clip) {
    rec.preroll(() => {
      g.toTitle();
      g.onTestStart({
        chapter: clip.chapter, checkpoint: clip.checkpoint, bossPhase: 1,
        god:false, fullInk:false, fullBombs:false, brushPower:1, bombLevel:1, companions:[], passives:[],
      });
    }, 2);
    if (w.currentCheckpoint !== clip.checkpoint) throw Error('未进入演武 ' + clip.checkpoint);
    f = 0;
    marks.push([time(),clip.name,clip.checkpoint]);
    route = w.enemies.find(e => e.data.cue === 'fork')?.data.passage;
    rock = w.enemies.find(e => e.data.cue === 'stoneChoice');
    shield = leader = undefined;
    stats = clip.chapter === 1
      ? {ink: p.ink, refill:0}
      : {banks:new Set(), medals:0, reeled:0};
  }

  // 读取场上实体和道具，区分击破、撤离和滚石撞击。
  function observe(oldInk) {
    if (rock) {
      if (!stats.drop && w.enemies.some(e => e.def.sprite === 'item_ink')) {
        stats.drop = true;
        marks.push([time(),'墨珠飞出']);
      }
      if (p.ink-oldInk >= .25) marks.push([time(),'接回墨珠',p.ink]);
      stats.refill = Math.max(stats.refill,p.ink-oldInk);
      shield ??= w.enemies.find(e => e.def.name === 'shieldkite');
      if (rock.hp <= 0) stats.broken = true;
      if (rock.data.ape.hp <= 0 && rock.data.decorative && rock.hp > 0) stats.rolling = true;
      if (stats.rolling && !stats.struck && !rock.dead && shield?.data.decorative) {
        stats.struck = true;
        marks.push([time(),'滚石撞盾']);
      }
      if (stats.struck && shield.hp <= 0 && shield.lastDamageSource === 'ink') stats.smashed = true;
    } else {
      if (!stats.path && route?.picked) {
        stats.path = route.path;
        marks.push([time(),'选岸',route.path]);
      }
      for (const e of w.enemies) {
        if (e.data.riverPath !== stats.path || !stats.path) continue;
        stats.banks.add(Math.sign(e.x-450));
        if (e.data.cue === 'bounty' && leader !== e) {
          leader = e;
          marks.push([time(),'领队入场',e.data.enemyType]);
        }
      }
      const medals = w.items.list.filter(it => it.kind === 'medal');
      if (leader?.hp <= 0 && leader.dead && medals.length) {
        stats.medals += medals.length;
        marks.push([time(),'击落领队',leader.data.enemyType,medals.length]);
        leader = undefined;
      }
      stats.reeled = Math.max(stats.reeled,medals.filter(it => it.reeled).length);
    }
  }
  rec.advance = stride => {
    const clip = clips[index];
    if (f < 0) start(clip);
    const stop = Math.min(clip.frames,f+stride);
    while (f < stop) {
      const oldInk = p.ink;
      clip.input();
      rec.tick();
      observe(oldInk);
      f++;
    }
    if (f === clip.frames) {
      if (stats.banks) {
        stats.banks = [...stats.banks].sort();
        stats.collected = w.medalIdx;
      }
      scenes.push({name:clip.name, end:time(), checkpoint:w.currentCheckpoint, score:w.score,
        lives:p.lives, noMiss:w.noMiss, ...stats});
      index++;
      f = -1;
    }
    return index === clips.length;
  };
  rec.stats = () => ({scenes});
}, 44);

assert.ok(result.duration >= 24 && result.duration <= 44);
assert.ok(result.scenes.every(s => s.lives === 3 && s.noMiss));
const [ink, roll, safe, gold] = result.scenes;
assert.ok(ink.broken && ink.drop && ink.refill >= .25 && !ink.rolling);
assert.ok(roll.rolling && roll.struck && roll.smashed && !roll.broken);
assert.ok(result.events.some(e => e.id === 'boss:bronze' && e.t >= ink.end && e.t < roll.end));
assert.equal(safe.path, 'shelter');
assert.equal(safe.checkpoint, 'W47');
assert.deepEqual(safe.banks, [1]);
assert.equal(safe.medals, 0);
assert.equal(gold.path, 'bounty');
assert.deepEqual(gold.banks, [-1,1]);
assert.ok(gold.medals >= 3 && gold.reeled >= 3 && gold.collected >= 3);
