// 五级火羽，普通难度。从巡检到焚身连续摄录，保留掉命、决死和段间过场。
// node tools/record-dragon-duel.mjs 输出目录 [URL 或 file: 地址] [--dry | --keyframes | --compact]
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';
import { duel, red } from './dragon-duel.mjs';

const {duel:run, marks, duration} = await record(duel,360,{ ...red, id:'red', film:true });
assert.ok(!run.god && !run.options.fullInk && !run.options.fullBombs);
assert.equal(run.result,'broken');
assert.equal(run.continues,0);
assert.deepEqual(run.bars.map(b=>b.phase),[1,2,3,4]);
const starts = marks.filter(e=>e[1]==='起段'), ends = marks.filter(e=>e[1]==='收段');
assert.equal(starts.length,4);
assert.equal(ends.length,4);
for (const [i,b] of run.bars.entries()) {
  assert.ok(b.broken && b.actions.length && b.journal);
  assert.equal(starts[i][2],b.phase);
  assert.equal(ends[i][2],b.phase);
  assert.ok(Math.abs(ends[i][0]-starts[i][0]-b.journal.inputSeconds)<.05,'影像和战报时长不符');
}
assert.ok(duration-ends[3][0]>2.9,'未录完纸身燃尽');
