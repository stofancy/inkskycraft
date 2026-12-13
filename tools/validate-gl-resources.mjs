// 用法：CHROME_PATH=... node tools/validate-gl-resources.mjs [本机 Vite 开发 URL]
// 只加载真实 WebGL2 管线中的目标模块，避免启动整局、烘焙图集及播放音频。
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const base = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
assert(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname), '请提供本机开发 URL');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  await page.setRequestInterception(true);
  page.on('request', request => request.isNavigationRequest()
    ? request.respond({ status: 200, contentType: 'text/html', body: '<!doctype html><link rel="icon" href="data:,"><canvas></canvas>' })
    : request.continue());
  await page.goto(base.href);
  const r = await page.evaluate(async () => {
    const { Renderer } = await import('./src/gl/renderer.ts');
    const { ParticleSystem, PK } = await import('./src/gl/particles.ts');
    const { RibbonBatch, RibbonRenderer, RS } = await import('./src/gl/ribbons.ts');
    const { Fluid } = await import('./src/gl/fluid.ts');
    const { Target } = await import('./src/gl/util.ts');
    const renderer = new Renderer(document.querySelector('canvas'));
    const gl = renderer.gl;
    const counts = [];
    let pointers = 0, depthAllocations = 0;
    const draw = gl.drawArraysInstanced.bind(gl);
    gl.drawArraysInstanced = (...args) => { counts.push(args[3]); draw(...args); };
    const vertex = gl.vertexAttribPointer.bind(gl);
    gl.vertexAttribPointer = (...args) => { pointers++; vertex(...args); };
    const storage = gl.renderbufferStorage.bind(gl);
    gl.renderbufferStorage = (...args) => { depthAllocations++; storage(...args); };

    const target = new Target(gl, 90, 120, 'rgba8');
    const particles = new ParticleSystem(gl, 2048);
    const emit = (x, n = 1, life = 1, delay = 0) => {
      for (let i = 0; i < n; i++) particles.emit({ kind: PK.Dot, x, y: 600, size: 50, r: 1, g: 0, b: 0, life, delay });
    };
    function row() {
      counts.length = pointers = 0;
      target.bind([0, 0, 0, 0]);
      particles.draw();
      const pixels = new Uint8Array(90 * 4);
      gl.readPixels(0, 60, 90, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return { dots: [20, 45, 70].map(x => pixels[x * 4] > 0), draws: counts.slice(), pointers };
    }
    emit(200); emit(700);
    const old = row();
    particles.reset(); emit(450);
    const restarted = row(), repeated = row();
    emit(450, 1025);
    const merged = row();
    particles.setCapacity(4096);
    const grown = row();
    particles.reset(); emit(200, 1024); emit(700, 4); row();
    particles.setCapacity(1024);
    const shrunk = row();
    particles.reset();
    emit(200, 1020); row(); emit(700, 8);
    const wrapped = row();
    particles.setCapacity(2048); emit(450, 1020);
    const expanded = row();
    particles.time = 2; emit(700, 8);
    const sparse = row();
    particles.setCapacity(4096);
    const migrated = row();
    particles.reset(); emit(200, 1, 0.25, 1);
    const delayed = row();
    particles.time = 3.1;
    const visible = row();
    particles.reset(); emit(200, 1024); emit(450, 1024, 0.1); emit(700); row();
    particles.time = 3.6;
    const split = row();

    // 两段红色横带被最后提交的绿色竖线覆盖。逐像素检查拐点两侧和绘制顺序。
    const batch = new RibbonBatch(), ribbons = new RibbonRenderer(gl);
    batch.strip([100, 600, 450, 600, 800, 600], 50, RS.Glow, 1, 0, 0);
    batch.line(450, 130, 450, 1070, 40, RS.Glow, 0, 1, 0);
    counts.length = 0;
    gl.disable(gl.BLEND);
    target.bind([0, 0, 0, 0]);
    const uniform2f = gl.uniform2f.bind(gl);
    let viewWrites = 0;
    gl.uniform2f = (...args) => { viewWrites++; uniform2f(...args); };
    ribbons.draw(batch, 1);
    ribbons.draw(batch, 2);
    const view = [900, 1200];
    ribbons.prog.set('uView', view);
    view[0] = 480;
    ribbons.prog.set('uView', view);
    gl.uniform2f = uniform2f;
    const active = gl.getParameter(gl.CURRENT_PROGRAM);
    const updated = gl.getUniform(active, gl.getUniformLocation(active, 'uView'));
    const line = new Uint8Array(90 * 4);
    gl.readPixels(0, 60, 90, 1, gl.RGBA, gl.UNSIGNED_BYTE, line);
    const ribbon = { draws: counts.slice(), viewWrites, updated: Array.from(updated),
      red: [20, 45, 70].map(x => line[x * 4] > 0), green: line[45 * 4 + 1] };

    // 交错只写墨、双写和只写光，覆盖四种乒乓纹理配对，再换画质复用已有附件。
    const fluid = new Fluid(gl, 'high');
    const sample = field => {
      const t = field.read, pixel = new Float32Array(4);
      t.bind();
      gl.readPixels(t.w >> 1, t.h >> 1, 1, 1, gl.RGBA, gl.FLOAT, pixel);
      return Array.from(pixel);
    };
    const triangles = gl.drawArrays.bind(gl);
    let passes = 0;
    gl.drawArrays = (...args) => { passes++; triangles(...args); };
    const dyes = (ink, glow, velocity = false) => {
      fluid.clear();
      counts.length = passes = 0;
      if (velocity) fluid.splat({ x: 450, y: 600, r: 72, vx: 360, vy: 160 });
      if (ink) fluid.splat({ x: 450, y: 600, r: 72, ink: [0.25, 0.125, 0.5, 1.4] });
      if (glow) fluid.splat({ x: 450, y: 600, r: 72, glow: [2, 0.5, 0.25] });
      fluid.step(1 / 60);
      return { ink: sample(fluid.ink), glow: sample(fluid.glow), draws: counts.slice(), passes };
    };
    const ink = dyes(true, false), both = dyes(true, true), glow = dyes(false, true), paired = dyes(true, true);
    fluid.setQuality('ultra');
    const resized = dyes(true, true), moving = dyes(true, true, true), idle = dyes(false, false);
    gl.drawArrays = triangles;

    // 使用游戏的预编译入口。两幕在同一位置往返，验证共享缓冲后旧地形不会串入下一幕。
    renderer.quality = 'high';
    renderer.playPx = { x: 0, y: 0, w: 183, h: 245 };
    const stages = [1, 2, 3].map(i => renderer.bgProgs('stage' + i));
    const prewarm = depthAllocations;
    const scene = new Target(gl, 4, 4, 'rgba16f');
    const frame = async (index, quality = 'high', w = 183, h = 245) => {
      const { s3, def } = stages[index - 1];
      s3.setQuality(quality);
      s3.resize(w, h);
      scene.resize(w, h);
      const params = [0, 1, 2, 3].map(i => def.params?.['p' + i] ?? [0, 0, 0, 0]);
      s3.render(scene, { time: 1.25, scroll: 108, beat: 0.3, flash: 0.05, params }, renderer.lights);
      const pixels = new Float32Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, pixels);
      if (!pixels.every(Number.isFinite) || !pixels.some((v, i) => v && i % 4 !== 3)) throw new Error('背景无效，幕次 ' + index);
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', pixels));
      return Array.from(hash, v => v.toString(16).padStart(2, '0')).join('');
    };
    const a = await frame(1), b = await frame(2), a2 = await frame(1);
    const firstPass = depthAllocations;
    const c = await frame(3, 'ultra', 184, 246);
    await frame(1, 'ultra', 184, 246);
    const b2 = await frame(2);
    return { gpu: renderer.gpuName(), error: gl.getError(), old, restarted, repeated, merged, grown,
      shrunk, wrapped, expanded, sparse, migrated, delayed, visible, split, ribbon,
      ink, both, glow, paired, resized, moving, idle, prewarm, firstPass, a, b, c, a2, b2 };
  });
  assert.equal(r.error, 0, 'WebGL 出错');
  assert.deepEqual(r.old.dots, [true, false, true]);
  assert.deepEqual(r.restarted.dots, [false, true, false], '重开后残留旧粒子');
  assert.deepEqual(r.restarted.draws, [1]);
  assert.deepEqual(r.repeated.dots, r.restarted.dots);
  assert.equal(r.repeated.pointers, 0, '同一顶点偏移重复设置属性指针');
  assert.deepEqual(r.merged.draws, [1026]);
  assert.deepEqual(r.grown.draws, r.merged.draws);
  assert.deepEqual(r.grown.dots, r.merged.dots);
  assert.deepEqual(r.shrunk.draws, [1024]);
  assert.deepEqual(r.shrunk.dots, [true, false, true]);
  assert.deepEqual(r.wrapped.dots, [true, false, true]);
  assert.deepEqual(r.expanded.dots, [true, true, true]);
  assert.deepEqual(r.sparse.draws, [8]);
  assert.deepEqual(r.migrated.dots, [false, false, true]);
  assert.deepEqual(r.migrated.draws, [8]);
  assert.deepEqual(r.delayed.dots, [false, false, false]);
  assert.deepEqual(r.visible.dots, [true, false, false]);
  assert.deepEqual(r.split.draws, [1024, 1]);
  assert.deepEqual(r.split.dots, [true, false, true]);
  assert.deepEqual(r.ribbon.draws, [3, 3]);
  assert.deepEqual(r.ribbon.red, [true, false, true]);
  assert.ok(r.ribbon.green > 0);
  assert.equal(r.ribbon.viewWrites, 2, '相同视口不重复写，原数组就地修改后必须写入');
  assert.deepEqual(r.ribbon.updated, [480, 1200]);
  for (const pair of [r.both, r.paired, r.resized]) {
    assert.deepEqual(pair.draws, [2], '双通道应在一次实例绘制中同时注入两笔');
    assert.equal(pair.passes, 1, '墨和光应共用一次平流');
    assert.equal(pair.ink[3], 1);
    assert.ok(pair.glow[0] > 1, '光晕不能被墨的 alpha 归一化');
  }
  assert.deepEqual(r.both.ink, r.ink.ink);
  assert.deepEqual(r.both.glow, r.glow.glow);
  assert.deepEqual(r.paired, r.both);
  assert.deepEqual(r.ink.glow, [0, 0, 0, 0]);
  assert.deepEqual(r.glow.ink, [0, 0, 0, 0]);
  assert.deepEqual(r.moving.draws, [3, 3]);
  assert.equal(r.moving.passes, 21, '极高画质保留 14 轮压力求解和 7 次其他全屏绘制');
  assert.ok(r.moving.ink[3] > 0 && r.moving.glow[0] > 0);
  assert.equal(r.idle.draws.length + r.idle.passes, 0);
  assert.equal(r.prewarm, 0, '高画质预编译不应提前分配深度缓冲');
  assert.equal(r.firstPass, 1, '相同尺寸的前两幕应共用一套深度缓冲');
  assert.equal(new Set([r.a, r.b, r.c]).size, 3);
  assert.equal(r.a, r.a2, '同一位置重返第一幕后像素不一致');
  assert.equal(r.b, r.b2, '切换画质、尺寸后重返第二幕像素不一致');
  console.log(JSON.stringify(r, null, 2));
} finally {
  await browser.close();
}
