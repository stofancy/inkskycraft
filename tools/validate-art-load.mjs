// node tools/validate-art-load.mjs。检查运行时的角色分镜与原始切图报告是否一致，不启动浏览器。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'vite';

const root = new URL('../public/', import.meta.url);
const [{ output }] = await build({
  configFile: false, publicDir: false, logLevel: 'error',
  define: { 'import.meta.url': JSON.stringify(new URL('assets/game.js', root).href) },
  build: { write: false, lib: { entry: 'src/art/index.ts', formats: ['es'], fileName: 'art' } },
});
const { ALL_SPRITES } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const actors = ALL_SPRITES.filter(d => /^art\/(player|companions|enemies)\//.test(d.sheet?.image));
const paths = new Set();
for (const actor of actors) {
  const { image, columns, rows, count, mode, fps } = actor.sheet;
  const meta = JSON.parse(readFileSync(new URL(image.replace(/\.png$/, '.json'), root), 'utf8'));
  for (const [key, value] of Object.entries({ columns, rows, count, mode, fps })) {
    assert.equal(value, meta[key], actor.id + ' ' + key);
  }
  assert.equal(actor.frames, count, actor.id);
  assert.deepEqual(actor.sheet.events ?? [], meta.events ?? [], actor.id);
  assert.deepEqual(actor.pivot, [actor.w, actor.h].map((size, i) =>
    (meta.anchorPixel[i] / meta.frameSize[i] - .5) * size), actor.id);
  assert.equal(typeof actor.draw, 'function', actor.id + ' 缺少绘制回退');
  const {trimX=0,trimY=0} = actor.sheet;
  if (trimX || trimY) {
    assert.deepEqual(meta.frameSize,[256,256]);
    for (const frame of meta.frames) {
      const [x0,y0,x1,y1] = frame.aligned.bbox;
      assert.ok(x0>=trimX && y0>=trimY && x1<=256-trimX && y1<=256-trimY, image+' 裁到了第 '+frame.index+' 帧');
    }
    const size = actor.id==='player' ? 145.134 : 96;
    assert.equal(actor.w,size*(1-trimX/128));
    assert.equal(actor.h,size*(1-trimY/128));
  }
  if (paths.has(image)) continue;
  const png = readFileSync(new URL(image, root));
  assert.equal(png.readUInt32BE(16), columns * meta.frameSize[0], image);
  assert.equal(png.readUInt32BE(20), rows * meta.frameSize[1], image);
  paths.add(image);
}
assert.equal(paths.size, 12, '角色分镜登记数量变化，请确认后更新');
console.log(`${actors.length} 个角色共享 ${paths.size} 张分镜，尺寸、帧数、帧率、播放方式、锚点、事件与切图报告一致。`);
