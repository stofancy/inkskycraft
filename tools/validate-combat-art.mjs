// npm run lab -- test combat-art --shots
// 铜雀开屏。演武选装，浏览器实按，战斗按 60 Hz 推进。只绘制评图帧，未指定 --shots 时仍检查送绘和 WebGL。
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { recordingBrowser } from './record-game.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const out = process.argv[3];
if (out) mkdirSync(out, { recursive: true });
const seed = 1745;
let sequence = 0;

async function checkView(page, mobile) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || /INVALID_OPERATION|INVALID_FRAMEBUFFER/.test(m.text())) errors.push(m.text());
  });
  await page.setViewport(mobile ? { width:390, height:844, isMobile:true, hasTouch:true } : { width:1440, height:960 });
  await page.evaluateOnNewDocument(({ seed, mobile }) => {
    Math.random = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
    localStorage.setItem('inksky.settings.v1', JSON.stringify({
      autoFire:false, quickMove:'auto', quality:mobile ? 'high' : 'ultra', renderScale:1, masterVol:0,
    }));
  }, { seed, mobile });
  await page.goto(url);
  await page.waitForFunction(() => window.__game?.state === 'title', { timeout:90000 });
  await page.evaluate(async mobile => {
    await document.fonts.ready;
    const g = window.__game, w = g.world, p = w.player;
    const enter = (weapon, passives) => g.onTestStart({
      chapter:1, checkpoint:'SPARROW', bossPhase:1, weapon, power:8, missile:4, brushPower:5,
      bombLevel:1, companions:[], passives, fullInk:false, fullBombs:false, god:false,
    });
    // 留一个真实主循环帧给触屏按键和画幅布局。之后从同一检查点重开，消除载入时间差。
    enter('red', []);
    const next = requestAnimationFrame.bind(window);
    window.nextFrame = () => new Promise(resolve => next(resolve));
    const last = nextFrame();
    window.requestAnimationFrame = () => 0;
    await last;
    if (mobile && !document.querySelector('.touch-deck:not([hidden])')) throw Error('触屏操作区未就绪');
    window.step = (n = 1) => {
      for (let i = 0; i < n; i++) { g.input.poll(); g.update(1 / 60); }
      if (g.state !== 'playing' || !p.alive || p.deathbombT || p.lives !== p.startLives)
        throw Error('演武中断或机心受击 ' + [g.state, w.t, p.lives]);
    };
    window.practice = (weapon, passives) => {
      g.toTitle();
      enter(weapon, passives);
      for (let i = 0; i < 1800 && !w.fightingBoss; i++) step();
      if (w.currentCheckpoint !== 'SPARROW' || !w.fightingBoss || p.weapon !== weapon ||
        p.power !== 8 || p.missile !== 4 || p.autoFire || w.debugAuto) throw Error('演武或装备错误');
      for (const old of document.querySelectorAll('.scr.on[aria-hidden="true"]')) old.remove();
      return { missile:p.missile, weapon, quality:g.r.quality, rect:g.r.playCss };
    };
  }, mobile);

  const practice = (weapon, passives = []) => page.evaluate((w, ids) => practice(w, ids), weapon, passives);
  const tick = n => page.evaluate(n => step(n), n);
  const keyboard = page.keyboard;
  const hold = async (key, n) => {
    await keyboard.down(key);
    await tick(n);
    await keyboard.up(key);
  };
  async function shot(label, crop) {
    const name = String(++sequence).padStart(2,'0') + '-' + label;
    const state = await page.evaluate(async () => {
      const g = window.__game, w = g.world, p = w.player, r = g.r;
      if (r.landscape) await r.landscape.decode();
      // 铜雀身形大，连发可能在这三帧里又打中别处，优先取三帧前的那一下。
      // 读取实际提交的接触点，区分主武器、追踪矢、打在无敌装甲上的火星。
      const contacts = [], hit = r.impact.hit;
      r.impact.hit = function (x, y, source, age, blocked, ...rest) {
        if (!blocked && source === p.weapon && age < .18) contacts.push({ x, y, age });
        return hit.call(this, x, y, source, age, blocked, ...rest);
      };
      try { g.render(); } finally { r.impact.hit = hit; }
      if (r.gl.isContextLost() || r.gl.getError()) throw Error('WebGL 绘制出错');
      return { x:p.x, y:p.y, focus:p.focus, fold:p.focusVis, firing:p.firing, bank:p.bank,
        active:w.brush.active, points:w.brush.pts.length / 2, wall:w.riposte.hasWalls,
        contact:contacts.find(c => Math.abs(c.age - .05) < .001) ?? contacts.sort((a,b) => a.age - b.age)[0], bullets:w.bullets.list.filter(b => !b.dead).length };
    });
    console.log(name, JSON.stringify(state));
    assert.deepEqual(errors, [], name);
    if (out) {
      let clip;
      if (crop) {
        const center = crop === 'hit' ? state.contact : state;
        assert.ok(center, name + ' 缺少主武器命中反馈');
        const width = crop === 'hit' ? 500 : 360, height = 320;
        const x = rect.x + Math.max(0, Math.min(rect.w - width, center.x * rect.w / 900 - width / 2));
        const y = rect.y + Math.max(0, Math.min(rect.h - height, center.y * rect.h / 1200 - height / 2));
        clip = { x, y, width, height, scale:2 };
      }
      // 合成器重设裁切倍率时偶尔只交回一张纯黑图。等待提交后重取同一战斗帧，不推进时间。
      const path = join(out, name + '.png');
      let png;
      for (let attempt=0; attempt<3; attempt++) {
        if (attempt) await page.evaluate(async () => {
          const g = window.__game;
          await nextFrame();
          g.render();
          g.r.gl.finish();
          await nextFrame();
        });
        png = await page.screenshot({ clip });
        // 最小的实拍是 320px 宽的复杂山谷，纯色帧通常只有 3~5 KiB。
        if (png.length > 16_384) break;
      }
      assert.ok(png.length > 16_384, name + ' 截图为空');
      writeFileSync(path, png);
    }
    return state;
  }

  const { rect, quality, missile } = await practice('red');
  console.log({ seed, mobile, quality, missile });
  await tick(55); // 等第一排翼炮发射
  const client = await page.createCDPSession();
  const at = (x,y) => ({ x:rect.x + x * rect.w / 900, y:rect.y + y * rect.h / 1200 });
  // 用设备事件时间采集压感，隔离两次截图之间的软件光栅化耗时。
  let timestamp = Date.now() / 1000;
  async function pen(action, x, y, frames) {
    timestamp += frames / 60;
    if (mobile) {
      const type = {down:'touchStart', move:'touchMove', up:'touchEnd'}[action];
      await client.send('Input.dispatchTouchEvent', {
        type, timestamp, touchPoints:action === 'up' ? [] : [{id:1, ...at(x,y)}],
      });
    } else {
      const type = {down:'mousePressed', move:'mouseMoved', up:'mouseReleased'}[action];
      await client.send('Input.dispatchMouseEvent', {
        type, timestamp, ...at(x,y), button:'left', buttons:action === 'up' ? 0 : 1, clickCount:1,
      });
    }
    // 触摸事件经合成线程合并，协议回执可能先于 pointermove。等浏览器派发，游戏时钟仍停在原帧。
    if (mobile && action === 'move') await page.evaluate(async (x,y) => {
      const b = window.__game.world.brush;
      const distance = () => Math.hypot(b.pts.at(-2)-x, b.pts.at(-1)-y);
      const previous = b.pts.slice(-2);
      for (let i = 0; i < 4 && !(distance() < 5); i++) await nextFrame();
      if (!(distance() < 5)) throw Error('触屏坐标偏差 ' + JSON.stringify({x,y, previous, at:b.pts.slice(-2), points:b.pts.length}));
    }, x, y);
    await tick(frames);
  }
  await pen('down', 118, 739, 3);
  if (!mobile) assert.ok((await shot('mouse-down')).active);
  for (const [x,y] of [[186,671],[284,618],[396,606],[535,638],[655,636]]) await pen('move',x,y,1);
  if (!mobile) assert.ok((await shot('mouse-fast')).points > 25);
  for (const [x,y] of [[729,604],[753,553],[721,506],[660,485],[569,492]]) await pen('move',x,y,2);
  const points = await page.evaluate(() => window.__game.world.brush.pts.slice());
  assert.ok(points.length > 90 && Math.hypot(points.at(-2)-569, points.at(-1)-492) < 5, '快速折返丢点 ' + JSON.stringify({count:points.length/2, end:points.slice(-2)}));
  if (!mobile) await shot('mouse-turn');
  await tick(14);
  timestamp += 14 / 60;
  const rest = await shot(mobile ? 'touch-hold' : 'mouse-hold');
  assert.ok(rest.active && rest.points === points.length / 2, '停笔期间意外收笔或添点');
  await pen('up',569,492,2);
  const wall = await shot(mobile ? 'touch-wall' : 'mouse-wall');
  assert.ok(!wall.active && wall.wall, '松手未成墙');
  await page.evaluate(pts => {
    const w = window.__game.world;
    const wall = w.riposte.walls[0];
    if (!(wall.pools?.[pts.length/2-1] > .5)) throw Error('停笔后墨池丢失');
    if (wall.pts.length !== pts.length || pts.some((v,i) => wall.pts[i] !== v)) throw Error('成墙偏离笔迹');
    for (let i = 0; i < 150 && wall.left > .16; i++) step();
    if (wall.left <= 0 || wall.left > .16) throw Error('未进入消散期');
  }, points);
  if (!mobile) assert.ok((await shot('mouse-fade')).wall);
  await tick(20);
  assert.equal(await page.evaluate(() => window.__game.world.riposte.hasWalls), false, '消散后残留墨墙');

  if (!mobile) for (const [weapon, cards] of [['red',['R1','R4']], ['blue',['B1','B4']], ['purple',['T1','T4']]]) {
    await practice(weapon, cards);
    await hold('ArrowUp', 34);
    await hold('ArrowLeft', 10);
    await keyboard.down('z');
    await tick(1);
    assert.equal(await page.evaluate(() => {
      const p = window.__game.world.player;
      return p.shots.filter(s => s.kind === 1).length === 2 * p.missile;
    }), true, '追踪矢未齐射');
    await keyboard.down('ShiftLeft');
    await page.evaluate(() => {
      const w = window.__game.world;
      for (let i = 0; i < 40 && !w.lastWeaponTarget; i++) step();
      if (!w.lastWeaponTarget) throw Error('主武器未命中铜雀');
      step(3);
    });
    const contact = (await shot(weapon + '-hit','hit')).contact;
    assert.ok(contact && Math.abs(contact.age - .05) < .001, '跳过三帧后命中反馈时钟偏移 ' + JSON.stringify(contact));
    await tick(36);
    const focused = await shot(weapon + '-focus');
    assert.ok(focused.focus && focused.firing && focused.fold > .98, '集中射击未收拢');
    await hold('ArrowRight', 10);
    await keyboard.up('ShiftLeft');
    await hold('ArrowLeft', 6);
    const turn = await shot(weapon + '-release','player');
    assert.ok(!turn.focus && turn.fold > 0 && turn.fold < .5 && turn.bank < 0 && turn.x < focused.x, '急转松手后未展开');
    await keyboard.up('z');
    await tick(12);
  }
  else {
    await practice('blue', ['B1','B4']);
    await tick(54);
    const buttons = await page.evaluate(() => ['shoot','focus'].map((key,id) => {
      const b = document.querySelector('[data-touch="' + key + '"]').getBoundingClientRect();
      if (!b.width) throw Error('触屏缺少 ' + key);
      return { id:id+2, x:b.x+b.width/2, y:b.y+b.height/2 };
    }));
    await client.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:buttons });
    await tick(38);
    const focused = await shot('touch-blue-focus');
    assert.ok(focused.focus && focused.firing && focused.fold > .98);
    await client.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
    await tick(4);
    assert.equal(await page.evaluate(() => window.__game.world.player.focus), false);
  }
  assert.deepEqual(errors, []);
}

const browser = await recordingBrowser();
try {
  for (const mobile of [false,true]) {
    const page = await browser.newPage();
    try { await checkView(page, mobile); }
    finally { await page.close(); }
  }
} finally { await browser.close(); }
