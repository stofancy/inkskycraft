// 普通演武，依次按 1 / 2 / 3 换色，X 泼墨。仅使用玩家可选的装备和检查点。
// node tools/record-mantra.mjs 输出目录 [预览 URL] [--dry | --keyframes]
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, rec = window.recorder;
  const scenes = [], { key, time, marks } = rec;
  const fights = [
    [3, 'KUN', 1, 5, 104, 292],
    [2, 'MIRAGE', 3, 5, 134, 324],
    [3, 'KUN', 4, 5, 136, 268],
  ];
  let frame = -1, index = 0, cast;
  rec.advance = stride => {
    const [chapter, checkpoint, bossPhase, bombLevel, skip, frames] = fights[index];
    if (frame < 0) {
      rec.preroll(() => {
        g.toTitle();
        g.onTestStart({ chapter, checkpoint, bossPhase, bombLevel, brushPower: 1,
          companions: [], passives: [], god: false, fullInk: false, fullBombs: false });
      }, skip);
      if (w.currentCheckpoint !== checkpoint) throw Error('未进入演武 ' + checkpoint);
      frame = 0;
      cast = null;
      marks.push([time(), checkpoint, bossPhase]);
    }
    const stop = Math.min(frame + stride, frames);
    for (; frame < stop; frame++) {
      if (frame === 1 || frame === 3) key('Digit' + (index + 1), frame === 1);
      if (frame === 26 || frame === 28) key('KeyX', frame === 26);
      rec.tick();
      const current = w.mantra.cast;
      if (current && !cast) {
        cast = current;
        marks.push([time(), cast.color, cast.grade]);
      }
      if (cast && !current && !scenes[index]) {
        scenes.push({ checkpoint, color: cast.color, grade: cast.grade, duration: frame - 25,
          landed: cast.landed.filter(Boolean).length, released: cast.released, finished: cast.finished,
          passes: cast.attacks.length, thunder: cast.lightningRound, lives: w.player.lives, bombs: w.player.bombs });
      }
    }
    if (frame === frames) { index++; frame = -1; }
    return index === fights.length;
  };
  rec.stats = () => ({ scenes });
});
assert.deepEqual(result.scenes.map(s => s.color), ['red', 'blue', 'purple']);
assert.ok(result.scenes.every(s => s.released && s.finished && s.landed === 5 && s.lives === 3 && s.bombs === 2));
assert.ok(result.scenes.slice(0,2).every(s => s.passes > 1));
assert.equal(result.scenes[2].thunder, 5);
