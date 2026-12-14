// 录制普通难度一个新周目的护桥战。只代按输入，照常计算碰撞、消耗、伤害和救援。
// node tools/record-battle.mjs 输出目录 [预览 URL] [--dry | --keyframes]
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, rec = window.recorder;
  const {key, marks, time: t} = rec;
  let arriving = -1, exit = -1, seq = 0, start = -1, convoy = -1;
  w.audio.music('title', 1.5);
  const strokes = [
    [1.52, .94, u => [231 + 441*u, 756 - 54*Math.sin(u*Math.PI)]],
    [4.56, .47, u => [70 + 762*u, 550 - 17*Math.sin(u*Math.PI)]],
    [7.53, .56, u => [795 - u*663, 513 + 23*Math.sin(u*Math.PI)]],
    [9.36, 1, u => [445 + 201*Math.sin(Math.PI*2*u), 220 + 172*Math.cos(Math.PI*2*u)]],
  ];
  const step = frame => {
    if (frame === 120) key('Enter', true);
    if (frame === 122) key('Enter', false);
    // 在山口横划拆炮，随后让同一局的火力带入断桥。
    if (frame === 218) key('KeyC', true);
    if (frame === 227) key('ArrowRight', true);
    if (frame === 268) {
      key('ArrowRight', false);
      key('KeyC', false);
    }
    if (frame === 316) marks.push(['破关', t(), w.player.power]);
    const s = w.bridge;
    if (s) {
      if (arriving < 0) {
        arriving = frame;
        marks.push(['出现', t()]);
      }
      const f = frame - arriving;
      if (f === 98 || f === 392) key('ArrowLeft', true);
      if (f === 116 || f === 412) key('ArrowLeft', false);
      if (f === 222) key('ArrowRight', true);
      if (f === 254) key('ArrowRight', false);
      const stroke = strokes[seq];
      if (stroke && s.time >= stroke[0]) {
        const [, duration, point] = stroke;
        if (start < 0) {
          if (w.brush.pointerDown(1, ...point(0))) {
            start = frame;
            marks.push(['落笔', t(), s.time, w.player.ink]);
          }
        } else {
          const u = Math.min(1, (frame - start)/(60*duration));
          w.brush.pointerMove(1, ...point(u), u === 1);
          if (u === 1) { start = -1; seq++; }
        }
      }
    } else if (arriving >= 0 && exit < 0) {
      marks.push(['结束', t()]);
      exit = frame;
    }
    if (exit >= 0) {
      const f = frame - exit;
      if (f === 150) key('Enter', true);
      if (f === 152) key('Enter', false);
      // 学完第一式，等第一排车露出车轴，以键盘落笔。
      if (convoy < 0 && w.enemies.some(e => !e.dead && e.data.cue === 'firstArt' && e.y >= 312 && e.y <= 360)) {
        convoy = frame;
        marks.push(['车阵', t(), w.progression.passiveHud()[0]?.id]);
      }
      if (convoy >= 0) {
        const k = frame - convoy;
        if (k === 18) key('KeyC', true);
        if (k === 22) key('ArrowRight', true);
        if (k === 54) { key('ArrowRight', false); key('KeyC', false); }
        if (k === 64) marks.push(['破阵', t(), w.progression.passiveHud()[0]?.triggers]);
      }
    }
    rec.tick();
  };
  rec.advance = stride => {
    for (let i = 0; i < stride; i += 2) {
      step(rec.frame);
      step(rec.frame);
      if (convoy >= 0 && rec.frame - convoy >= 224) return true;
    }
    return false;
  };
  rec.stats = () => ({state: g.state, saved: w.rescued, returned: w.riposte.count, lives: w.player.lives});
});

assert.equal(result.marks[0][2], 2, '开局应斩断双炮并接到火力');
assert.equal(result.saved, 3);
assert.deepEqual(result.events.filter(e => e.id.startsWith('line:')).map(e => e.id),
  ['line:bridge', 'line:cross', 'line:clear']);
assert.equal(result.lives, 3);
assert.equal(result.state, 'playing');
assert.ok(result.marks.at(-1)[2] >= 1, '刚学会的第一招应能斩断车阵');
