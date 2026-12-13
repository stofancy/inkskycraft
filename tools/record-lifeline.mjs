// node tools/record-lifeline.mjs 输出目录 [URL 或 file:// 离线地址] [--dry | --keyframes]
// 新游戏从断桥开始连续录制。故意漏接第一球，连灯救人，第二球兜住再松手反击。
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, rec = window.recorder;
  const { marks, time, tick } = rec;
  let slipped, caught, second, leaving, noticed, fire, held, crossY, winged;
  const line = (step, length, from, to, y, arch, hold = false) => {
    if (step < 0 || step > length) return;
    const u = step / length;
    const x = from + (to - from) * u;
    if (!step) {
      if (!w.brush.pointerDown(1, from, y)) throw Error('无法起笔 ' + time());
    } else w.brush.pointerMove(1, x, y - arch * Math.sin(Math.PI * u), step === length && !hold);
  };
  rec.preroll(() => { g.toTitle(); g.onStart(); }, 850, () => !!w.bridge);
  if (!w.bridge) throw Error('没到断桥');
  rec.advance = stride => {
    for (let i = 0; i < stride; i++) {
      const f = rec.frame, b = w.bridge;
      line(f-94, 46, 230, 705, 760, 42);
      if (b?.lifeline) {
        const a = b.lifeline;
        if (slipped == null) {
          slipped = f;
          marks.push([time(), '失足', a.worker]);
        }
        line(f-slipped-33, 35, a.x, a.toX, a.y, 6);
      }
      if (caught == null && b?.retreat[0]?.line?.pulledAt) {
        caught = f;
        marks.push([time(), '拉回桥面', w.rescued]);
      }
      if (caught && b?.attack && second == null) {
        second = f;
        marks.push([time(), '第二球']);
      }
      if (second != null && f - second === 67) {
        const path = b.firePath;
        crossY = path.y0 + .22 * (path.y - path.y0);
      }
      if (crossY != null) line(f-second-67, 31, 803, 98, crossY, 0, true);
      if (b?.attack?.ward === 'caught' && held == null) {
        held = f;
        marks.push([time(), '湿墨接火']);
      }
      if (held != null && f === held + 14) w.brush.pointerMove(1, 98, crossY, true);
      if (b?.returning && !fire) {
        fire = f; winged = b.returningWithWings;
        marks.push([time(), '反击', winged]);
      }
      if (w.rescued > (noticed ?? 0)) {
        noticed = w.rescued;
        marks.push([time(), '上岸', noticed]);
      }
      if (b?.ending && leaving == null) leaving = f;
      tick();
      if (g.state === 'growth' || (leaving != null && f - leaving >= 94)) return true;
      if (f > 1500) throw Error('过桥超时');
    }
    return false;
  };
  rec.stats = () => ({ saved: w.rescued, crew: w.chapterPath.bridgeCrew, lives: w.player.lives,
    caught, held, fire, winged, returned: w.riposte.count });
}, 26);

assert.equal(result.saved, 3);
assert.equal(result.crew, 7);
assert.ok(result.caught > 0 && result.held > result.caught && result.fire >= result.held + 14);
assert.equal(result.winged, true, '湿墨接住后松手应展翼回击');
assert.equal(result.marks.find(m => m[1] === '拉回桥面')[2], 0, '握住绳头不能提前记分');
assert.equal(result.events.filter(e => e.id === 'boss:bridge_break').length, 1);
