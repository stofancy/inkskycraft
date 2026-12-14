// node tools/validate-ink-material.mjs。只查笔路和交接，色调与飞白仍需实拍。
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

globalThis.WebGL2RenderingContext = {};
const { module: { inkStroke } } = await runnerImport('/src/gl/ink-stroke.ts', { configFile: false });
const { module: { RibbonBatch, RS } } = await runnerImport('/src/gl/ribbons.ts', { configFile: false });
const { module: { Riposte } } = await runnerImport('/src/game/riposte.ts', { configFile: false });

const pts = Object.freeze(Array.from({ length: 26 }, (_, i) => i % 2 ? 410 : 200 + 8 * i));
const fast = Object.freeze(pts.filter((_, i) => !(i % 2)).map((_, i) => i ? 2200 : 0));
const slow = fast.map(x => x ? 240 : 0);
const batch = new RibbonBatch();
function draw(path, speeds) {
  batch.clear();
  inkStroke(batch, path, speeds, 1, 0);
  assert.equal(batch.beamCount, 0);
  assert.ok(batch.data.subarray(0, batch.count * 16).every(Number.isFinite));
  return batch.data.slice(0, batch.count * 16);
}
assert.equal(draw([], []).length, 0);
assert.equal(draw([55, 77], [0])[14], RS.InkDrop);
draw([22, 80, 43, 80, 22, 80, 22, 95], fast);
const quick = draw(pts, fast);
const heavy = draw(pts, slow);
assert.ok(heavy.at(-11) - heavy.at(-9) > (quick.at(-11) - quick.at(-9)) * 1.4, '慢行铺毫应比快划更宽');
const wall = new Riposte({});
assert.ok(wall.wall(pts, { minX: 200, maxX: 392, minY: 410, maxY: 410 }, fast));
batch.clear();
wall.draw({ ribbonTop: batch });
assert.equal(batch.count * 16, quick.length);
for (let i = 0; i < quick.length; i += 16) {
  assert.deepEqual(batch.data.slice(i, i + 9), quick.slice(i, i + 9), '成墙时保留墨迹位置、宽度及纸纹');
  assert.deepEqual(batch.data.slice(i + 12, i + 14), quick.slice(i + 12, i + 14), '笔程一致');
  if (quick[i + 14] === RS.Writing) assert.equal(batch.data[i + 14], RS.InkWall);
}
console.log('通过起笔、折返、速度压感、墨墙接续检查');
