// 以普通难度的演武检查点录制第二、三幕，只传入按键与运笔输入。
// node tools/record-highlights.mjs 输出目录 [预览 URL] [--dry | --keyframes]
// 默认输出 30fps 帧序列和 render-mix 事件。--dry 仅跑判定，--keyframes 每 0.6 秒抓图。
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, rec = window.recorder;
  const {key, marks, time} = rec;
  const scenes = [];

  // 在演武页选战役与阶段，进场前摇、重复的首领预警不纳入成片。
  const left = 'ArrowLeft', right = 'ArrowRight', up = 'ArrowUp', focus = 'ShiftLeft';
  const hold = (f, code, a, b = a + 2) => {
    if (f === a || f === b) key(code, f === a);
  };
  const stroke = (f, a, duration, point) => {
    if (f === a) {
      if (!w.brush.pointerDown(1, ...point(0))) throw Error('无法起笔 ' + time());
      marks.push([time(), '落笔', w.player.ink]);
    } else if (f > a && f <= a + duration) {
      w.brush.pointerMove(1, ...point((f-a)/duration), f === a + duration);
    }
  };
  // skip 和 frames 以 60 Hz 计。固定两步一帧，片段长度取偶数。
  const clips = [
    // 断缆救舟，等船开出再切镜。
    {chapter: 2, checkpoint: 'W07', skip: 48, frames: 178, input(f) {
      hold(f, left, 8, 23);
      stroke(f, 56, 35, u => [313+86*u,563+247*u]);
      hold(f, right, 118, 141);
    }},
    // 横斩两端的追兵，向上靠近灯舟。
    {chapter: 2, checkpoint: 'W55', skip: 38, frames: 208, input(f) {
      stroke(f, 59, 42, u => [766-627*u,374-13*Math.sin(u*Math.PI)]);
      hold(f, up, 109, 147);
      hold(f, right, 163, 185);
    }},
    // 切紫电拆楼锁，再画墙拦截弹幕。
    {chapter: 2, checkpoint: 'MIRAGE', phase: 3, skip: 133, frames: 346, input(f) {
      hold(f, 'Digit3', 12);
      hold(f, left, 37, 72);
      hold(f, focus, 83, 121);
      hold(f, right, 124, 185);
      stroke(f, 192, 40, u => [831-750*u,715-48*Math.sin(u*Math.PI)]);
      hold(f, left, 249, 274);
    }},
    // 依次进入左右雷柱，变红后立即脱身。
    {chapter: 3, checkpoint: 'W31', skip: 41, frames: 304, input(f) {
      hold(f, left, 38, 70);
      hold(f, right, 87, 118);
      hold(f, right, 161, 194);
      hold(f, left, 216, 248);
    }},
    // 鲲的最后一阶段连续拍到化鹏，包含躲避吸口、泼墨、切回火羽和拦弹。
    {chapter: 3, checkpoint: 'KUN', phase: 4, skip: 86, frames: 1244, input(f) {
      hold(f, 'Digit2', 5);
      hold(f, focus, 17, 145);
      hold(f, left, 155, 195);
      hold(f, 'KeyX', 268);
      hold(f, right, 285, 309);
      hold(f, focus, 323, 400);
      hold(f, right, 440, 476);
      hold(f, left, 570, 605);
      hold(f, 'Digit1', 617);
      // 等第二次反噬在第 655 步结算再回中。提前折返会重新进入吸口，少一次反噬。
      hold(f, right, 657, 677);
      hold(f, focus, 678, 721);
      hold(f, left, 740, 751);
      stroke(f, 772, 32, u => [92+705*u,631+32*Math.sin(Math.PI*u)]);
      // 最后一口等红线锁定再向左脱身，靠吸口反噬击破。留足化鹏与展开双翼的时间。
      hold(f, left, 900, 934);
    }},
    // 另起鹏的第三阶段，绕金心画圈。
    {chapter: 3, checkpoint: 'PENG', phase: 3, skip: 131, frames: 506, input(f) {
      stroke(f, 104, 70, u => [450+155*Math.sin(6.283*u),530+138*Math.cos(6.283*u)]);
    }},
  ];
  let index = 0, f = -1;
  const start = clip => {
    rec.preroll(() => {
      g.toTitle();
      g.onTestStart({
        chapter: clip.chapter, checkpoint: clip.checkpoint, bossPhase: clip.phase ?? 1,
        god: false, fullInk: false, fullBombs: false, brushPower: 1, bombLevel: 1, companions: [], passives: [],
      });
    }, clip.skip);
    if (w.currentCheckpoint !== clip.checkpoint) throw Error('未进入演武 ' + clip.checkpoint);
    f = 0;
    marks.push([time(), '开场', clip.checkpoint, clip.phase ?? 1]);
  };
  rec.advance = stride => {
    const clip = clips[index];
    if (f < 0) start(clip);
    const stop = Math.min(clip.frames, f + stride);
    while (f < stop) {
      clip.input(f);
      rec.tick();
      f++;
    }
    if (f === clip.frames) {
      const p = w.player;
      scenes.push({
        t: time(), checkpoint: w.currentCheckpoint, saved: w.rescued, lives: p.lives, combo: w.riposte.count,
        score: w.score, phase: w.bossE?.data.phase, weapon: p.weapon, seals: w.brush.sealed, track: rec.track,
      });
      index++;
      f = -1;
    }
    return index === clips.length;
  };
  rec.stats = () => ({scenes});
}, 48);

assert.ok(result.duration >= 25 && result.duration <= 47);
assert.ok(result.scenes.every(s => s.lives === 3));
assert.deepEqual(result.scenes.slice(0,4).map(s => s.saved), [1,1,0,1]);
assert.equal(result.scenes[4].checkpoint, 'PENG');
assert.equal(result.events.filter(e => e.id === 'line:city').length, 1);
assert.equal(result.scenes[5].seals, 1);
assert.equal(result.scenes[5].track, 'clear');
