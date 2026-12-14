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
function draw(path, speeds, pools) {
  batch.clear();
  inkStroke(batch, path, speeds, 1, 0, false, false, pools);
  assert.equal(batch.beamCount, 0);
  assert.ok(batch.data.subarray(0, batch.count * 16).every(Number.isFinite));
  return batch.data.slice(0, batch.count * 16);
}
assert.equal(draw([], []).length, 0);
assert.equal(draw([55, 77], [0])[14], RS.InkDrop);
draw([22, 80, 43, 80, 22, 80, 22, 95], fast);
const corner = Object.freeze([0, 0, 15, 0, 30, 0, 45, 0, 45, 15, 45, 30, 45, 45]);
const turn = draw(corner, fast);
const strip = turn.slice(-16 * (corner.length / 2 - 1));
for (let i = 0; i < corner.length / 2; i++) {
  const off = i ? (i-1)*16+4 : 0;
  const err = Math.hypot((strip[off] + strip[off+2])/2 - corner[i*2],
    (strip[off+1] + strip[off+3])/2 - corner[i*2+1]);
  if (i === 0 || i === 6) assert.ok(err < .001, '首尾偏离触点');
  if (i === 3) assert.ok(err > 2, '折锋过硬');
  assert.ok(err < 6.001, '笔迹偏离判定线');
}
const quick = draw(pts, fast);
const heavy = draw(pts, slow);
assert.ok(heavy.at(-11) - heavy.at(-9) > (quick.at(-11) - quick.at(-9)) * 1.4, '慢行铺毫应比快划更宽');
const wall = new Riposte({});
assert.ok(wall.wall(pts, { minX: 200, maxX: 392, minY: 410, maxY: 410 }, fast));
batch.clear();
const foreground = new RibbonBatch();
wall.draw({ ribbonInk: batch, ribbonTop: foreground });
assert.equal(foreground.count, 0, '成墙后墨迹不应挡住破片或敌弹');
assert.equal(batch.count * 16, quick.length);
for (let i = 0; i < quick.length; i += 16) {
  assert.deepEqual(batch.data.slice(i, i + 9), quick.slice(i, i + 9), '成墙时保留墨迹位置、宽度及纸纹');
  assert.deepEqual(batch.data.slice(i + 12, i + 14), quick.slice(i + 12, i + 14), '笔程一致');
  if (quick[i + 14] === RS.Writing) assert.equal(batch.data[i + 14], RS.InkWall);
}
assert.equal(batch.data[9], 0, '松手瞬间淡墨还没渗开');
wall.walls[0].left -= .2;
batch.clear();
wall.draw({ ribbonInk: batch, ribbonTop: foreground });
assert.ok(batch.data[9] > .4 && batch.data[9] < .6, '水迹从笔锋下渐渐洇开');
const pools = fast.map((_,i)=>i===fast.length-1 ? .9 : 0);
const pooled = draw(pts,fast,pools);
assert.equal(pooled.length, quick.length+16, '停笔后应留下墨池');
assert.equal(pooled[14], RS.InkWash);
wall.clearShots();
wall.wall(pts,{ minX:200,maxX:392,minY:410,maxY:410 },fast,pools);
batch.clear();
wall.draw({ribbonInk:batch, ribbonTop:foreground});
assert.equal(batch.count * 16, pooled.length);
for (let i=0; i<pooled.length; i+=16) {
  assert.deepEqual(batch.data.slice(i,i+9), pooled.slice(i,i+9),'成墙保留停笔墨池');
}
console.log('通过起笔、折返、速度压感、停笔渗墨、墨墙接续检查');
