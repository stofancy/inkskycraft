// node tools/validate-atlas.mjs。用真实精灵规格跑图集构建，CPU 校验装箱、批次、UV 与各档存储量。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'vite';

// 复用工程的分镜 glob 和类型擦除，内存构建只取元数据，不启动开发服务器。
const [{ output }] = await build({
  configFile: false, logLevel: 'error',
  // 总控进程起过开发服务器后 NODE_ENV 会变成 development，图片目录跟着算错，这里固定按构建版取图。
  define: { 'import.meta.env.DEV': 'false', 'import.meta.url': JSON.stringify(new URL('../public/art/atlas.js', import.meta.url).href) },
  plugins: [{
    name: 'atlas-check', enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/src/gl/atlas.ts')) return code + "\nexport { ALL_SPRITES } from '../art'; export * from './atlas-pack';";
    },
  }],
  build: { write: false, minify: false, lib: { entry: 'src/gl/atlas.ts', formats: ['es'], fileName: 'atlas' } },
});
globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });
const { ALL_SPRITES, Atlas, ATLAS_CELL, ATLAS_LOD, ATLAS_PAD, packAtlas } =
  await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

const rect = (pw, ph) => ({ pw, ph, x: 0, y: 0, layer: 0 });
assert.deepEqual(packAtlas([], 2048, 1), { width: ATLAS_CELL, height: ATLAS_CELL, layers: 1 });
assert.throws(() => packAtlas([rect(2049, 16)], 2048, 256), /上限/);
assert.throws(() => packAtlas([rect(80, 80), rect(80, 80)], 128, 1), /上限/);
const holes = [rect(96, 64), rect(64, 64), rect(32, 64)];
const copy = structuredClone(holes);
assert.deepEqual(packAtlas(holes, 128, 1), { width: 96, height: 128, layers: 1 });
packAtlas(copy, 128, 1);
assert.deepEqual(copy, holes);
assert.deepEqual(holes[2], { pw: 32, ph: 64, x: 64, y: 64, layer: 0 });

// 不解码图片或执行美术绘制。读取 PNG IHDR 或 WebP 尺寸头，保留运行时同源去重、尺寸限制和帧数逻辑。
const sizes = new Map();
function readImageSize(data) {
  if (data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = data.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return [data.readUIntLE(24, 3) + 1, data.readUIntLE(27, 3) + 1];
    if (chunk === 'VP8L') {
      const bits = data.readUInt32LE(21);
      return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
    }
    if (chunk === 'VP8 ') return [data.readUInt16LE(26) & 0x3fff, data.readUInt16LE(28) & 0x3fff];
  }
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}
globalThis.Image = class {
  set src(url) {
    const path = new URL(url);
    const data = readFileSync(path);
    [this.width, this.height] = readImageSize(data);
    sizes.set(path.pathname.slice(path.pathname.indexOf('/art/') + 1), this);
  }
  async decode() {}
};
const noop = () => {};
const defs = ALL_SPRITES.filter(d => !d.id.startsWith('preview_')).map(d => ({
  ...d, draw: noop, articulate: d.articulate ? noop : undefined, glow: d.glow ? noop : undefined,
}));
const clips = [];
const opaque = new Uint8ClampedArray(2048 * 2048 * 4).fill(255);
const masked = id => /^(e|b|m|s2|s3|pipeline)_/.test(id) || /^pd-(head|body|claw|tail|register|stamp)$/.test(id);
let scratch;
globalThis.document = { createElement() {
  const ctx = new Proxy({
    rect: (...args) => clips.push(args),
    getImageData(x, y, width, height) {
      assert.ok(width * height * 4 <= opaque.length);
      return { width, height, data: opaque.subarray(0, width * height * 4) };
    },
  }, { get: (o, key) => o[key] ?? noop });
  scratch = { getContext: () => ctx };
  return scratch;
} };

async function validate(scale, limit, glowScale = scale) {
  let tex, uploads = 0, bytes = 0, failAllocation = false;
  const live = new Set();
  const gl = {
    MAX_TEXTURE_SIZE: 1, MAX_ARRAY_TEXTURE_LAYERS: 2, TEXTURE_MAX_LEVEL: 3,
    getParameter: key => key === 1 ? limit : 256,
    createTexture: () => { const t = {}; live.add(t); return t; },
    deleteTexture: t => assert.ok(live.delete(t)), getExtension: () => null, pixelStorei: noop,
    bindTexture: (_, t) => { tex = t; },
    getTexParameter: () => !failAllocation,
    texStorage3D(_, levels, format, w, h, layers) {
      assert.ok(w <= limit && h <= limit && layers <= 256);
      assert.equal(w % ATLAS_CELL + h % ATLAS_CELL, 0);
      assert.equal(levels, ATLAS_LOD + 1);
      Object.assign(tex, { w, h, layers, used: new Set(), frames: new Map(), maxW: 0, maxH: 0, peak: 0 });
      for (let l = 0; l < levels; l++) bytes += (w >> l) * (h >> l) * layers * 4;
    },
    texParameteri(_, key, value) { if (key === this.TEXTURE_MAX_LEVEL) tex.lod = value; },
    generateMipmap() {
      assert.equal(tex.lod, ATLAS_LOD);
      assert.ok(tex.peak <= tex.maxW * tex.maxH, '暂存画布超过最大单帧宽高预算');
    },
    texSubImage3D(_, level, x, y, z, w, h, depth, format, type, canvas) {
      uploads++;
      assert.ok(w <= scratch.width && h <= scratch.height && scratch.height <= tex.h);
      tex.peak = Math.max(tex.peak, scratch.width * scratch.height);
      assert.ok(w <= canvas.width && h <= canvas.height && x + w <= tex.w && y + h <= tex.h && z < tex.layers);
      assert.equal((x % ATLAS_CELL) + (y % ATLAS_CELL) + (w % ATLAS_CELL) + (h % ATLAS_CELL), 0);
      for (let v = y; v < y + h; v += ATLAS_CELL) for (let u = x; u < x + w; u += ATLAS_CELL) {
        const key = (z * tex.h + v) * tex.w + u;
        assert.ok(!tex.used.has(key), '批次相互覆盖');
        tex.used.add(key);
      }
      let nextY = 0;
      for (const [dx, dy, dw, dh] of clips) {
        assert.equal(dx, ATLAS_PAD);
        assert.equal(dy, nextY + ATLAS_PAD);
        assert.equal(w, Math.ceil((dw + 2 * ATLAS_PAD) / ATLAS_CELL) * ATLAS_CELL);
        tex.maxW = Math.max(tex.maxW, w);
        const rows = Math.ceil((dh + 2 * ATLAS_PAD) / ATLAS_CELL) * ATLAS_CELL;
        tex.maxH = Math.max(tex.maxH, rows);
        nextY += rows;
        assert.ok(dx + dw <= w - ATLAS_PAD && dy + dh <= nextY - ATLAS_PAD);
        tex.frames.set([z, x + dx, y + dy, dw, dh].join(), [x, y + dy - ATLAS_PAD, x + w, y + nextY]);
      }
      assert.equal(nextY, h);
      clips.length = 0;
    },
  };
  const atlas = new Atlas(gl, masked);
  await atlas.build(defs, scale, undefined, glowScale);
  const { albedo, glow } = atlas;
  for (const def of defs) {
    const info = atlas.get(def.id);
    assert.equal(info.id, def.id);
    // 核对实际显示上限，避免借缩小主角或其他精灵通过预算。首领分件会放大特写，存图倍率由各自的文件定，只限最大值。
    const detail = def.id === 'b_devourer_glow' ? 0
      : def.id === 'companion_chiyan' ? .88
      : def.id.startsWith('companion_') ? .62
      : def.id === 'pd-pillar' ? 1.6
      : def.id === 'pd-bridge' ? 1.65
      : def.id === 'pd-stamp' ? 2.2
      : def.id.startsWith('boss-') ? def.albedoScale ?? 1
      : 1;
    assert.ok(detail <= 5, def.id + ' 存图倍率过大');
    assert.equal(def.albedoScale ?? 1, detail, def.id + ' albedoScale 变化，请核对预算');
    if (masked(def.id) && detail > 0) assert.ok(info.maskR > 0 && info.mask.some(Boolean), def.id);
    else {
      assert.equal(info.mask.length, 0);
      assert.equal(info.maskR, 0);
    }
    const images = Array.isArray(def.image) ? def.image : null;
    assert.equal(info.frames.length, def.sheet?.count ?? def.frames ?? images?.length ?? 1, def.id);
    for (const [index, frame] of info.frames.entries()) {
      // 只有参与碰撞的分件才烘焙逐帧遮罩。笔尖、飞羽、游龙装饰必须保持空遮罩。
      if (def.articulate && masked(def.id) && detail > 0) {
        assert.ok(frame.mask?.some(Boolean) && frame.mask.length === info.mask.length, def.id+' 分镜缺少遮罩');
        assert.notEqual(frame.mask,info.mask);
      } else assert.equal(frame.mask,undefined);
      const path = def.sheet?.image ?? (images ? images[index % images.length] : def.image);
      const image = sizes.get(path);
      if (path) assert.ok(image, path);
      const dw = Math.min(Math.ceil(def.w * scale), image ? Math.ceil(image.width / (def.sheet?.columns ?? 1)) - 2 * (def.sheet?.trimX ?? 0) : Infinity);
      const dh = Math.min(Math.ceil(def.h * scale), image ? Math.ceil(image.height / (def.sheet?.rows ?? 1)) - 2 * (def.sheet?.trimY ?? 0) : Infinity);
      const albCapW = def.sheet ? dw : (image ? image.width : dw);
      const albCapH = def.sheet ? dh : (image ? image.height : dh);
      assert.equal(!!frame.glow, !!def.glow);
      for (const [t, uv] of [[albedo, frame], [glow, frame.glow]]) {
        if (!uv) continue;
        const x = Math.round(uv.u0 * t.w), y = Math.round(uv.v0 * t.h);
        const w = Math.round(uv.u1 * t.w) - x, h = Math.round(uv.v1 * t.h) - y;
        const slot = t.frames.get([uv.layer, x, y, w, h].join());
        assert.ok(slot, 'UV 未指向实际上传的帧');
        // 同源别名沿用主帧的规格。
        if (!def.sheet || def.id === defs.find(d => d.sheet?.image === def.sheet.image && d.albedoScale === def.albedoScale).id) {
          const target = t === albedo ? scale * detail : def.softGlow ? 1 : glowScale;
          const capW = t === albedo ? albCapW : dw, capH = t === albedo ? albCapH : dh;
          assert.equal(w, Math.min(capW, Math.max(1, Math.ceil(def.w * target))), def.id);
          assert.equal(h, Math.min(capH, Math.max(1, Math.ceil(def.h * target))), def.id);
        }
        // 模拟 GPU 的单精度 UV，验证每一级的双线性采样范围均在本图块内。
        for (const [a, b, size, start, end] of [[uv.u0, uv.u1, t.w, slot[0], slot[2]], [uv.v0, uv.v1, t.h, slot[1], slot[3]]]) {
          for (let l = 0; l <= t.lod; l++) {
            const low = Math.fround(a) * (size >> l), high = Math.fround(b) * (size >> l);
            assert.ok(low + 1e-5 >= (start >> l) + .5 && high - 1e-5 <= (end >> l) - .5);
          }
        }
      }
    }
  }
  if (limit === 4096) {
    const area = t => t.w * t.h * t.layers;
    // 上限按实测用量加一成。只拦意外暴涨，删图后用量降了可以跟着收紧。
    if (scale === 1.25) assert.ok(area(glow) <= 3_120_000, '发光图集超预算 ' + area(glow));
    if (scale === 1.5) assert.ok(area(albedo) <= 41_400_000, '图集超预算 ' + area(albedo));
    if (scale === 2.5) assert.ok(area(albedo) <= 72_400_000, '图集超预算 ' + area(albedo));
    if (glowScale === 1) assert.ok(area(glow) <= 2_380_000, '低档发光图集超预算 ' + area(glow));
    for (const t of [albedo, glow]) assert.ok(area(t) < t.used.size * ATLAS_CELL ** 2 * 1.08, '图集空隙超预算');
    assert.ok(uploads <= 225, '图集上传批次超预算 ' + uploads);
  }
  const dims = t => `${t.w}×${t.h}×${t.layers}`;
  console.log(limit, scale, glowScale, dims(albedo), dims(glow), `${(bytes / 2 ** 20).toFixed(1)} MiB`, `${uploads} 次上传`);
  if (glowScale === 1) {
    const cached = atlas.get('e_rotor'), mask = cached.mask;
    const check = () => {
      assert.equal(live.size, 2);
      assert.ok(live.has(albedo) && live.has(atlas.glow));
      assert.equal(atlas.albedo, albedo);
      assert.equal(atlas.get('e_rotor'), cached);
      assert.equal(cached.mask, mask);
      assert.ok(cached.frames.every(f => f.glow));
    };
    const frame = cached.frames[0].glow;
    failAllocation = true;
    await assert.rejects(atlas.setGlowScale(scale), /无法分配发光图集/);
    check();
    assert.equal(atlas.glow, glow);
    assert.equal(cached.frames[0].glow, frame);
    failAllocation = false;
    await atlas.setGlowScale(scale);
    check();
    assert.notEqual(atlas.glow, glow);
    assert.notEqual(cached.frames[0].glow, frame);
    const burst = [1, scale, 1].map(s => atlas.setGlowScale(s));
    assert.equal(burst[2], burst[0]);
    await burst[2];
    check();
    assert.deepEqual(cached.frames[0].glow, frame);
    assert.equal(dims(atlas.glow), dims(glow));
  }
}

for (const limit of [4096, 2048]) {
  for (const scale of [1.25, 1.5, 1.75, 2, 2.25, 2.5]) await validate(scale, limit);
  await validate(2.25, limit, 1);
}
