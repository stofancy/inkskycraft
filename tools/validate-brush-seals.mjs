// node tools/validate-brush-seals.mjs [预览地址]。逐点走真实画笔，单独推进灼伤与飞行时钟。
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(new URL('?stage=1&diff=normal', process.argv[2] ?? 'http://127.0.0.1:5173/').href);
  await page.waitForFunction(() => window.__game?.state === 'playing', { timeout: 60000 });
  const result = await page.evaluate(() => {
    const game = window.__game, w = game.world, p = w.player, brush = w.brush;
    game.update = () => {};
    function setup(...talents) {
      w.newGame();
      w.resetStage();
      p.autoFire = false;
      p.ink = 1;
      p.invuln = 0;
      for (const id of talents) w.progression.talents.set(id, 1);
    }
    function draw(pts) {
      if (!brush.pointerDown(1, ...pts[0])) throw Error('无法起笔');
      for (let i = 1; i < pts.length; i++) brush.pointerMove(1, ...pts[i], i === pts.length - 1);
    }
    const square = x => [[x - 24,126], [x + 24,126], [x + 24,174], [x - 24,174], [x - 24,126]];
    const heavy = x => w.spawn({ sprite: 'e_chariot', hp: 2000, noCollide: true }, x, 150);
    function trace(times) {
      setup('W2');
      w.shop.state.sealCharges = 2;
      const boss = w.spawn({ sprite: 'b_kun_body', hp: 1050, armor: .85, noCollide: true }, 450, 150);
      boss.phaseLock = true;
      draw(Array(times).fill(square(450)).flat());
      const hp = boss.hp;
      w.progression.update(.5);
      return { hp, burned: hp - boss.hp, score: w.score, count: brush.sealed, xp: w.progression.brushXP,
        chain: w.chain, pins: w.shop.state.sealCharges, stamps: brush.stamps.length };
    }
    const once = trace(1), retraced = trace(5);
    function cut(span, closed = false, latch = false) {
      setup('W1','W4');
      const root = w.spawn({sprite:'m_leigong',hp:1000,boss:{name:'雷公',phases:2},noCollide:true},450,470);
      root.phaseLock = root.invulnerable = true;
      const part = w.attach(root, {sprite:'m_leigong_drum',hp:270,sealBreak:latch}, [0,-320]);
      draw(closed ? square(450) : [[450-span/2,150], [450+span/2,150]]);
      const first = part.maxHp-part.hp;
      for (let i = 0; i<66; i++) w.progression.update(1/60);
      return [first, part.maxHp-part.hp];
    }
    const shortCut = cut(44), fullCut = cut(180), drum = cut(0,true), latch = cut(0,true,true);
    // 最接近笔尖的是自己来时的线。它不能把前段真正包住目标的环挤掉。
    setup();
    const mark = w.spawn({sprite:'e_chariot', hp:2000, noCollide:true}, 450, 250);
    draw([[120,200],[400,200],[500,200],[500,300],[400,300],[400,250]]);
    const magnet = [brush.sealed, mark.hp < mark.maxHp];
    setup();
    draw([[120,200],[500,200],[500,300]]);
    magnet.push(brush.stamps.length);
    setup('W2', 'W4');
    w.shop.state.sealCharges = 2;
    const a = heavy(300), b = heavy(600);
    draw([...square(300), ...square(600)]);
    w.progression.update(.5);
    const split = [a.maxHp - a.hp, b.maxHp - b.hp, brush.sealed, w.shop.state.sealCharges];

    setup('W2');
    w.shop.state.sealCharges = 2;
    const enemy = heavy(450);
    draw(square(450));
    w.progression.update(.2);
    draw(square(460));
    for (let i = 0; i < 48; i++) w.progression.update(1 / 60);
    const overlap = [enemy.maxHp - enemy.hp, brush.sealed, w.score];

    // 只防同一目标的重复结算。鱼鳍仍能被再次打断，新一阶段或封印自然结束后可以再封。
    setup();
    const fin = heavy(450);
    fin.phaseLock = true;
    fin.data.phase = 1;
    draw(square(450));
    for (let i = 0; i < 12; i++) w.tick(1 / 60);
    draw(square(450));
    const interrupted = fin.data.lastSealedAt === w.t && brush.sealed === 1;
    fin.data.phase = 2;
    draw(square(450));
    for (let i = 0; i < 170; i++) w.tick(1 / 60);
    draw(square(450));
    const refreshed = [interrupted, brush.sealed, fin.maxHp - fin.hp];

    setup();
    draw(Array(8).fill([[400,600], [420,600]]).flat());
    const short = p.invuln;
    draw([[400,600], [520,600]]);
    const protectedTime = p.invuln;
    w.bullets.spawn(p.x, p.y, 0, 0, { hard: true });
    for (let i = 0; i < 16; i++) w.tick(1 / 60);
    const early = p.deathbombT;
    for (let i = 0; i < 4; i++) w.tick(1 / 60);
    const late = p.deathbombT;
    setup();
    p.invuln = 2;
    draw([[400,600], [700,600]]);
    const longer = p.invuln;

    setup('Q2');
    const shield = w.companions.team[1];
    const delayed = w.bullets.spawn(p.x, p.y - 185, Math.PI / 2, 132, { delay: .23 });
    const hard = w.bullets.spawn(p.x + 25, p.y - 185, Math.PI / 2, 132, { delay: .23, hard: true });
    for (let i = 0; i < 12; i++) w.tick(1 / 60);
    const waiting = shield.active;
    for (let i = 0; i < 60; i++) w.tick(1 / 60);
    return { once, retraced, split, overlap, refreshed, magnet, short, protectedTime, early, late, longer, waiting,
      shortCut, fullCut, drum, latch,
      blocked: delayed.dead && !hard.dead && shield.count === 1 };
  });
  console.log(result);
  assert.deepEqual(errors, []);
  assert.deepEqual(result.retraced, result.once);
  const {shortCut,fullCut,drum,latch} = result;
  assert.ok(fullCut[1]>fullCut[0]*2.9 && fullCut[1]<100, '完整一挥应有两道回笔');
  assert.ok(shortCut.every((n,i)=>n>0 && n<fullCut[i]*.22), '极短划不能靠回笔取得全额伤害');
  assert.ok(drum[0]>0 && drum[0]<80 && latch[0]===160, '收甲的笔伤与圈锁破招分开');
  assert.deepEqual(result.magnet, [1,true,0]);
  assert.equal(result.once.hp, 672);
  assert.ok(Math.abs(result.once.burned - 35 * .85) < 1e-6);
  assert.deepEqual(result.split, [217,217,2,1]);
  assert.ok(Math.abs(result.overlap[0] - 230) < 1e-6);
  assert.deepEqual(result.overlap.slice(1), [1,3000]);
  assert.deepEqual(result.refreshed, [true,3,780]);
  assert.equal(result.short, 0);
  assert.equal(result.protectedTime, .3);
  assert.ok(result.early === 0 && result.late > 0);
  assert.equal(result.longer, 2);
  assert.ok(result.waiting === 0 && result.blocked);
} finally {
  await browser.close();
}
