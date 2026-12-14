// 六段普通演武。npm run lab -- record bosses --offline --compact
// 取景和混音由 record-game、lab/media 处理，--dry 只核对按键、落笔和实战事件。
import assert from 'node:assert/strict';
import {record} from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, p = w.player, rec = window.recorder;
  const {time, key, marks} = rec;
  const scenes = [];
  let index = 0, f = 0, scene, pen, last = 0;
  function hold(code, start, end) {
    if (f === start || f === end) key(code, f === start);
  }
  function circle({x, y}, radius = 86) {
    if (!w.brush.pointerDown(1, x, y - radius)) throw Error('无法起笔 ' + scene.checkpoint + ' ' + f);
    pen = {x, y, radius, start:f};
    marks.push([time(), '起笔', Math.round(x), Math.round(y)]);
  }

  // 每镜持续 36 帧的整数倍，使关键帧、20 fps 与 30 fps 的切点一致。
  const clips = [
    {chapter:1, checkpoint:'SPARROW', bossPhase:6, frames:360, weapon:'purple', action:'金矢逆转机心',
      input() {
        if (f === 124) circle({x:355, y:478}, 89);
        hold('ArrowLeft', 150, 169);
        hold('ArrowRight', 200, 220);
      }},
    {chapter:2, checkpoint:'PAGODA', bossPhase:1, frames:360, weapon:'red', action:'拆开下层链',
      input(b) {
        if (f === 47) circle(b.data.parts[0]);
        hold('ArrowRight', 100, 135);
        hold('ArrowLeft', 226, 242);
        if (f === 289) circle(b.data.parts[2]);
      }},
    {chapter:2, checkpoint:'MIRAGE', bossPhase:1, frames:360, weapon:'blue', action:'圈住实珠截浪',
      input(b) {
        hold('ArrowRight', 6, 22);
        if (f === 85) circle(b.children.find(n => n.def.sprite === 'b_mirage_pearl'));
        hold('ArrowLeft', 181, 216);
      }},
    {chapter:3, checkpoint:'LEIGONG', bossPhase:1, frames:432, weapon:'red', action:'圈锤截击',
      input(b) {
        hold('ArrowLeft', 137, 170);
        hold('ArrowRight', 232, 265);
        if (f === 338) circle(b.children.find(n => n.data.bodyPhase === 'hammer' && n.frame));
      }},
    {chapter:3, checkpoint:'KUN', bossPhase:4, frames:396, weapon:'blue', action:'挣脱吸口',
      input() {
        hold('ArrowRight', 145, 193);
        hold('ArrowLeft', 224, 264);
      }},
    {chapter:3, checkpoint:'PENG', bossPhase:1, frames:432, weapon:'red', action:'圈翼截风',
      input(b) {
        hold('ArrowLeft', 197, 226);
        if (f === 318) circle(b.children.find(n => n.data.bodyPhase === 'wing' && !n.mirror), 105);
        hold('ArrowRight', 357, 384);
      }},
  ];
  function begin({chapter, checkpoint, bossPhase, weapon}) {
    rec.preroll(() => {
      g.toTitle();
      g.onTestStart({chapter, checkpoint, bossPhase, weapon, power:2, missile:0, brushPower:1, bombLevel:1,
        companions:[], passives:[], god:false, fullInk:false, fullBombs:false});
    }, 900, () => w.fightingBoss);
    if (!w.fightingBoss || w.currentCheckpoint !== checkpoint || w.activeBossPhase !== bossPhase)
      throw Error('演武未就绪 ' + checkpoint);
    scene = {checkpoint, bossPhase, start:time(), events:[], hit:false};
    marks.push([time(), checkpoint, bossPhase]);
    last = 0;
  }
  rec.advance = stride => {
    for (let i = 0; i < stride; i++) {
      const clip = clips[index];
      if (!f) begin(clip);
      clip.input(w.bossE);
      if (pen && f > pen.start) {
        const u = (f - pen.start) / 26, a = u * Math.PI * 2;
        w.brush.pointerMove(1, pen.x + pen.radius * Math.sin(a), pen.y - pen.radius * Math.cos(a), u === 1);
        if (u === 1) pen = null;
      }
      rec.tick();
      const events = w.journal.bar?.events ?? [];
      while (last < events.length) {
        const {label} = events[last++];
        scene.events.push(label);
        marks.push([time(), label]);
      }
      scene.hit ||= !p.alive || p.deathbombT > 0;
      if (++f === clip.frames) {
        scenes.push({...scene, end:time(), lives:p.lives, caught:w.riposte.count,
          counter:scene.events.includes(clip.action)});
        f = 0;
        if (++index === clips.length) return true;
      }
    }
    return false;
  };
  rec.stats = () => ({scenes});
});
assert.equal(result.scenes.length, 6);
for (const scene of result.scenes) {
  assert.ok(scene.counter, scene.checkpoint + ' 未完成反制');
  assert.ok(!scene.hit && scene.lives === 3, scene.checkpoint + ' 受击');
}
