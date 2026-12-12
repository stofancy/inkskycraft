// 在开发服务的音频预览页验证真实素材、流式就绪状态和主输出静音。
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
});
try {
  const page = await browser.newPage();
  await page.goto(new URL('tools/audio.html', process.argv[2] ?? 'http://127.0.0.1:5173/').href);
  await page.click('#music button');
  await page.evaluate(() => window.audioPreview.init());
  await page.waitForFunction(() => window.audioPreview.diagnostics().playing?.deck.el.currentTime > 0);
  const { status, short } = await page.evaluate(async () => {
    const { SFX_MATERIALS } = await import('../src/audio/materials.ts');
    return { status: window.audioPreview.diagnostics().status, short: SFX_MATERIALS.map(m => m.id) };
  });
  assert.equal(status['music:title'], 'ready');
  assert.equal(status['music:stage1'], 'idle');
  assert.equal(status['music:boss'], 'idle');
  for (const id of short) assert.equal(status[id], 'ready', id);

  const peaks = await page.evaluate(async () => {
    const audio = window.audioPreview, graph = audio.diagnostics().G;
    const meter = graph.ctx.createAnalyser();
    meter.fftSize = 16384;
    graph.master.connect(meter);
    const data = new Float32Array(meter.fftSize);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    async function measure(level) {
      audio.setVolumes(1, 0, level);
      await wait(900); // 让音量平滑过渡，并排空上一段波形
      audio.sfx('laser_fire', { vol: 0.7 });
      await wait(160);
      meter.getFloatTimeDomainData(data);
      return data.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0);
    }
    return { muted: await measure(0), audible: await measure(1) };
  });
  assert.ok(peaks.muted < 1e-5 && peaks.audible > 0.01, JSON.stringify(peaks));

  const cues = await page.evaluate(async () => {
    const { buildGraph } = await import('../src/audio/engine.ts');
    const { playSfx } = await import('../src/audio/sfx.ts');
    // 离线逐个渲染，避免背景音乐或前一声的尾音造成假阳性。
    async function render(id, pitch = 1) {
      const ctx = new OfflineAudioContext(1, 44100, 44100);
      const graph = buildGraph(ctx);
      graph.lp.frequency.value = 820; // 模拟执笔时的世界低通
      playSfx(graph, id, 0.01, { pitch });
      const data = (await ctx.startRendering()).getChannelData(0);
      const peak = data.reduce((v, x) => Math.max(v, Math.abs(x)), 0);
      // 清铃起音后的基音占主导，在同样长的窗口比较两次上岸的音高。
      let cycles = 0;
      for (let i = 3600; i < 8800; i++) if (data[i - 1] <= 0 && data[i] > 0) cycles++;
      return { id, peak, cycles };
    }
    const sounds = [];
    for (const id of ['roar', 'ricochet', 'rush', 'plank', 'safe']) sounds.push(await render(id));
    const high = await render('safe', 1.5);
    const audio = window.audioPreview;
    for (let i = 0; i < 20; i++) audio.sfx('ricochet');
    audio.sfx('safe', { pitch: 1.5 });
    const events = audio.diagnostics().log.filter(e => ['ricochet', 'safe'].includes(e.event));
    return { sounds, ratio: high.cycles / sounds.at(-1).cycles, events: events.map(e => e.material) };
  });
  for (const sound of cues.sounds) assert.ok(sound.peak > 0.02 && sound.peak < 0.99, JSON.stringify(sound));
  assert.ok(Math.abs(cues.ratio - 1.5) < 0.1, JSON.stringify(cues));
  assert.deepEqual(cues.events, ['synth:ricochet', 'synth:safe']);

  for (const id of ['stage2', 'stage3', 'finalboss']) {
    await page.evaluate(id => window.audioPreview.music(id, .08), id);
    await page.waitForFunction(id => {
      const song = window.audioPreview.diagnostics().playing;
      return song?.id === id && typeof song.beat === 'function' && song.beat().phase > 0;
    }, {}, id);
  }
  await page.setRequestInterception(true);
  page.on('request', r => r.url().endsWith('/audio/music/boss.ogg') ? r.abort() : r.continue());
  await page.evaluate(() => window.audioPreview.music('boss'));
  await page.waitForFunction(() => window.audioPreview.diagnostics().status['music:boss'] === 'failed');
  console.log({ ready: short.length + 1, idle: 2, peaks, cues, failedTrack: 'boss' });
} finally {
  await browser.close();
}
