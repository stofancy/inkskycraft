// 三个实战站位回归。运行 node tools/validate-boss-movement.mjs [预览地址]。
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.waitForFunction(() => window.__game?.state === 'title', { timeout: 60000 });
  await page.evaluate(async () => {
    const last = new Promise(r => requestAnimationFrame(r));
    window.requestAnimationFrame = () => 0;
    await last;
  });
  for (const diff of ['easy', 'normal', 'hard']) {
    const result = await page.evaluate(diff => {
      const g = window.__game, w = g.world, p = w.player;
      function check(ok, message) {
        if (!ok) throw Error([diff, w.currentCheckpoint, w.t.toFixed(2), message].join(' '));
      }
      function tick(frames = 1) {
        for (let i = 0; i < frames; i++) { g.input.poll(); g.update(1 / 60); }
      }
      function until(done, frames = 2100) {
        while (!done() && frames-- > 0) tick();
        check(done(), '未到达 ' + done);
      }
      function hold(code, frames) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        tick(frames);
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      }
      function begin(chapter, checkpoint, bossPhase) {
        g.toTitle();
        w.setDifficulty(diff);
        g.onTestStart({ chapter, checkpoint, bossPhase, god: false, fullInk: false, fullBombs: false,
          brushPower: 1, bombLevel: 1, companions: [], passives: [] });
        p.autoFire = true;
      }
      const safe = () => p.lives === p.startLives && !p.deathbombT;
      const cue = name => w.enemies.find(n => !n.dead && n.data.cue === name);

      // 上一阶段靠紫雷打掉两锁，下一阶段开始时战机就在中锁正中。
      begin(2, 'MIRAGE', 2);
      hold('Digit3', 1); hold('ArrowUp', 79);
      until(() => w.bossE?.data.phase === 3);
      const mid = w.bossE.data.parts[1], start = w.t;
      check(mid.data.volley && p.x === mid.x && p.y === mid.y && !w.bulletCount(), '中锁未预警');
      tick(20); hold('ArrowRight', 15);
      until(() => w.bulletCount(), 60);
      const warning = w.t - start;
      tick(24);
      check(warning >= .65 && safe(), '换阶段来不及躲弹');

      // 第一次落羽横移闪避。第二次贴顶不动，检查攻击确实落在预告通道里。
      begin(1, 'SPARROW', 1);
      hold('ArrowUp', 150);
      until(() => cue('featherRain'));
      tick(24); hold('ArrowRight', 14);
      until(() => !cue('featherRain'));
      until(() => cue('featherRain'));
      const { x, warn } = cue('featherRain').data.rain;
      check(safe() && x === p.x, '落羽偏离预警');
      until(() => p.deathbombT > 0, 150);
      check(w.bullets.list.some(b => b.dead && b.x === x && b.size === 16), '顶端仍可站桩');

      // 保住鹏翼的对照组。各难度的瞄准羽都应在旧机位留下中央弹。
      begin(3, 'PENG', 2);
      const eye = () => cue('arrayEye');
      until(() => eye()?.data.wingAim);
      const { aim } = eye().data.wingAim;
      until(() => w.bulletCount(), 90);
      check(w.bullets.list.some(b => Math.abs(b.angle - aim) < 1e-5), '瞄准弹从预警线两侧漏过');
      until(() => p.deathbombT > 0, 600);
      check(w.bullets.list.some(b => b.dead), '原地不动未被瞄准弹命中');

      // 紫雷可拆翼。原地等到停火仍需主动开锁，再用纯方向键和初级火羽解完整阵。
      begin(3, 'PENG', 1);
      p.power = 4;
      hold('Digit3', 1);
      until(() => eye()?.data.recovery, 4000);
      tick(750);
      check(safe() && eye()?.invulnerable && w.bossE.hpFrac === 1, '停火后自动破阵');
      p.power = 1;
      hold('Digit1', 1);
      hold('ArrowUp', 23);
      for (const name of ['左阵眼', '右阵眼', '中阵眼']) {
        until(eye);
        const n = eye();
        check(n.data.weakLabel === name, '阵眼跳过 ' + name);
        tick(32);
        const dx = n.x - p.x;
        hold(dx < 0 ? 'ArrowLeft' : 'ArrowRight', Math.round(Math.abs(dx) / 7));
        until(() => n.dead, 900);
      }
      until(() => w.trial?.kind === 'boss', 600);
      check(safe(), '停火补救期间受击');
      return { diff, lockWarning: warning.toFixed(2), featherWarning: warn.toFixed(2), eyes: 3 };
    }, diff);
    console.log(result);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
