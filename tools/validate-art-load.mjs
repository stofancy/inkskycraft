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
globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });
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
    const size = {player:145.134,e_chariot:147.875,e_mountainape:119.4375,e_crane:59.15,
      e_turtle:104.37,e_kite:89.025}[actor.id] ?? 96;
    assert.ok(Math.abs(actor.w-size*(1-trimX/128))<1e-6,actor.id);
    assert.ok(Math.abs(actor.h-size*(1-trimY/128))<1e-6,actor.id);
  }
  if (paths.has(image)) continue;
  const png = readFileSync(new URL(image, root));
  assert.equal(png.readUInt32BE(16), columns * meta.frameSize[0], image);
  assert.equal(png.readUInt32BE(20), rows * meta.frameSize[1], image);
  paths.add(image);
}
// 笔和常态护阵复用泼墨图集的局部。逐一检查帧数，未知的新分件仍需显式登记。
const panels = {
  player_plume: ['bomb/phoenix',1],
  player_ward_head: ['bomb/azure',1],
  player_ward_body: ['bomb/loong',2],
  fx_brush_tip: ['ink-brush',1],
};
for (const [id,[asset,count]] of Object.entries(panels)) {
  const actor = ALL_SPRITES.find(d=>d.id===id);
  assert.equal(actor?.image,'art/vfx/'+asset+'.webp',id);
  assert.equal(actor.frames ?? 1, count, id);
  assert.equal(typeof actor.draw,'function',id+' 缺少绘制回退');
  if (id!=='player_ward_head') assert.equal(typeof actor.articulate,'function',id+' 丢失分件裁切');
}
for (const asset of [...Object.values(panels).map(p=>p[0]),'bomb/drum']) {
  const webp = readFileSync(new URL('art/vfx/'+asset+'.webp', root));
  assert.equal(webp.toString('ascii',8,16),'WEBPVP8X',asset);
  assert.ok(webp[20]&16,asset+' 丢失透明通道');
  const size = [webp.readUIntLE(24,3)+1,webp.readUIntLE(27,3)+1];
  assert.deepEqual(size,asset==='ink-brush' ? [256,512] : [1254,1254],asset);
}
const articulated = ALL_SPRITES.filter(d => d.articulate && !Object.hasOwn(panels,d.id));
const workshop = new Set();
const bossParts = new Set();
for (const actor of articulated) {
  if (typeof actor.image === 'string' && actor.image.startsWith('art/bosses/')) {
    const webp = readFileSync(new URL(actor.image, root));
    assert.equal(webp.toString('ascii',0,4),'RIFF',actor.id+' 首领分件需为 WebP');
    assert.equal(webp.toString('ascii',8,12),'WEBP',actor.id+' 首领分件需为 WebP');
    // 纸龙身子和铜雀的门是满幅底图，本来就不透明。
    if (!['pd-body','boss-sparrow-gate','boss-sparrow-relief'].includes(actor.id)) {
      assert.equal(webp.toString('ascii',8,16),'WEBPVP8X',actor.id+' 首领分件需为透明 WebP');
      assert.ok(webp[20]&16,actor.id+' 丢失透明通道');
    }
    assert.ok((actor.frames ?? 1) >= 1, actor.id);
    bossParts.add(actor.id);
    continue;
  }
  assert.equal(actor.image, 'art/enemies/ch1/workshop/' + actor.id.slice(2) + '.png');
  const png = readFileSync(new URL(actor.image, root));
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20),png[25]], [256,256,6], actor.id+' 需要带透明度的原画');
  assert.equal(actor.frames, actor.id==='e_inksnail' ? 6 : 3, actor.id);
  assert.equal(typeof actor.draw, 'function', actor.id+' 缺少绘制回退');
  workshop.add(actor.image);
}
assert.equal(workshop.size,6,'山城机关原画未全部装配');
assert.equal(paths.size, 11, '角色分镜登记数量变化，请确认后更新');
console.log(`${actors.length} 个角色共享 ${paths.size} 张分镜，另有 ${workshop.size} 台关节机关、${bossParts.size} 件首领分件和 4 种战斗分件。尺寸、帧数、帧率、播放方式、锚点、事件与切图报告一致。`);
