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
  console.log({ ready: short.length + 1, idle: 2, peaks, failedTrack: 'boss' });
} finally {
  await browser.close();
}
