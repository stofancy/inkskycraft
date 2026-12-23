// CHROME_PATH=... node tools/validate-pilgrimage.mjs [Vite 开发或预览 URL]
// 从空存档的标题开始。保留真实图集、碰撞、输入与菜单，只省略逐帧绘制和声音。
// 这是可复跑的脚本路线，不能用来估计新手通关率或实际渲染帧率。
import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import puppeteer from 'puppeteer-core';
import {buildRevision} from './build-revision.mjs';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
assert.ok(!url.search, '请用无调试参数的游戏入口');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  if (url.protocol === 'file:') await page.setOfflineMode(true);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluateOnNewDocument(() => {
    const raf = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = fn => window.__game ? 0 : raf(fn);
  });
  await page.goto(url.href);
  await page.waitForFunction(() => window.__game?.state === 'title', { polling: 100, timeout: 60000 });
  const report = await page.evaluate(pilgrimage);
  const ink = report.ending?.signatures;
  const summary = JSON.stringify({...report, ending: report.ending && {...report.ending, signatures:ink?.map(p=>p.length/2)}}, null, 2);
  console.log(summary);
  if (process.argv[4]) await writeFile(process.argv[4], summary + '\n');
  assert.deepEqual(errors, []);
  // 从玩家所在的浏览器存档读回。不能用模拟器另算一套快杀时间，也要保留中断时最后一份记录。
  const combat = await page.evaluate(()=>JSON.parse(localStorage.getItem('inksky.combat.v1') ?? '[]')[0]);
  if (process.argv[5] && combat) await writeFile(process.argv[5], JSON.stringify(combat,null,2) + '\n');
  assert.equal(report.state, 'ending', '普通路线未抵达结局，检查最后一幕的事件与提示');
  assert.deepEqual(report.stages.map(s => s.stage), [1, 2, 3]);
  assert.equal(combat?.mode,'主线');
  assert.equal(combat.status,'won');
  assert.equal(combat.stage,3);
  if (process.argv[5]) assert.equal(combat.revision, buildRevision(), '战报版本和本批构建不一致');
  const duel = combat.bars.filter(b=>b.boss==='纸龙');
  assert.deepEqual(duel.map(b=>b.phase),[1,2,3,4],'完整主线丢失纸龙战报');
  assert.equal(combat.hits,report.stages.reduce((n,s)=>n+s.deaths.length,0),'主线掉命数不符');
  for (const b of combat.bars) {
    const paid = Object.values(b.damage).reduce((a,n)=>a+n,0);
    assert.ok(Math.abs(b.hp - b.remaining - (b.bypassed ?? 0) - paid) < .1,b.name+' 实扣伤害和来源之和不符');
    assert.ok(b.inputSeconds>0 && b.result!=='active',b.name+' 战报未结段');
  }
  console.log('主线战报 · 纸龙分段实操秒',duel.map(b=>b.inputSeconds).join(' / '));
  assert.deepEqual(report.ending.savedByStage, report.stages.map(s => s.rescued));
  assert.equal(report.ending.finalScore, report.stages.at(-1).total);
  assert.ok(ink.length === 3 && ink.every(p => p.length >= 8 && p.length <= 192));
  const spans = ink.map(p => [0,1].map(axis => {
    const a = p.filter((_,i)=> i%2 === axis);
    return Math.max(...a) - Math.min(...a);
  }));
  assert.ok(spans[0][0]>420 && spans[0][1]<5 && spans[1][0]<5 && spans[1][1]>300 && Math.min(...spans[2])>245);
  for (const s of report.stages) {
    assert.equal(s.encounters, s.expected, s.stageName + ' 遭遇数与关卡定义不符');
    assert.equal(s.total, s.score + s.bonus);
    assert.equal(s.noMiss, !s.deaths.length);
    assert.ok(s.seal && s.kills && s.strokes && s.choices.length, s.stageName + ' 缺少实战记录');
    assert.ok(s.sealLock, s.stageName + ' 亮心期间缺少误按检查');
  }
  const dir = await mkdtemp(join(tmpdir(), 'inksky-journey-'));
  try {
    const client = await page.createCDPSession();
    await client.send('Browser.setDownloadBehavior', {behavior:'allow',downloadPath:dir});
    const click = selector => page.$eval(selector, el => el.click());
    await click('.view-scroll');
    await page.waitForFunction(() => document.querySelector('.keepsake button:enabled:first-child'), {polling:50,timeout:7000});
    await click('.keepsake button:first-child');
    for (let i=0; i<80 && !(await readdir(dir)).some(f=>f.endsWith('.png')); i++) await new Promise(r=>setTimeout(r,50));
    const name = (await readdir(dir)).find(f=>f.endsWith('.png'));
    assert.ok(name, '画卷没有成功下载');
    const png = await readFile(join(dir,name));
    assert.equal(png.readUInt32BE(0),0x89504e47);
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)], [2172,724]);
    if (process.argv[3]) await writeFile(process.argv[3],png);
    await click('.keepsake button:last-child');
    assert.equal(await page.evaluate(() => !!document.querySelector('.end:not([inert]) .view-scroll.on')), true);
    assert.deepEqual(errors, []);
    console.log('下载成功', name, png.length);
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
} finally {
  await browser.close();
}

function pilgrimage() {
  const g = window.__game, w = g.world, p = w.player;
  const stages = [], seed = 1745;
  let random = seed, frame = 0, data;
  Math.random = () => ((random = (1664525 * random + 1013904223) >>> 0) / 4294967296);
  const start = performance.now();
  performance.now = () => start + frame * 1000 / 60;
  g.input.onFirstGesture = null;
  g.ui.popup = () => {}; // 没有绘制帧，无需积累数千个飘字节点。
  const screen = g.ui.screen;
  g.ui.screen = (name, payload) => { data = payload; screen(name, payload); };

  // 所有按键走 Input 的方向归一、边沿触发和输入缓冲，菜单也使用同一套按键。
  let held = [];
  function tick(keys = []) {
    for (const code of held) if (!keys.includes(code)) dispatchEvent(new KeyboardEvent('keyup', {code}));
    for (const code of keys) if (!held.includes(code)) dispatchEvent(new KeyboardEvent('keydown', {code}));
    held = keys;
    frame++;
    g.input.poll();
    g.update(1 / 60);
  }
  function confirm(key = 'Enter') {
    for (let i = 0; i < 18; i++) tick(); // 等菜单入场保护结束，同时松开战斗按键
    tick([key]);
  }

  let pen, ready = 0;
  // 对应 main.ts 的画布拖动，按逻辑坐标采样。跨帧运笔，墨量不足时由游戏自行断笔。
  function draw(point, steps) {
    if (pen || frame < ready) return false;
    const sample = i => {
      const [x, y] = point(i / steps);
      return [Math.max(0, Math.min(900, x)), Math.max(0, Math.min(1200, y))];
    };
    if (!w.brush.pointerDown(1, ...sample(0))) return false;
    pen = { sample, steps, i: 0 };
    ready = frame + steps + 20;
    stage.strokes++;
    return true;
  }
  function line(x, y, x1, y1) {
    return draw(t => [x + (x1 - x) * t, y + (y1 - y) * t], 18);
  }
  function circle({ x, y }, r) {
    return draw(t => [x + r * Math.sin(2 * Math.PI * t), y + r * Math.cos(2 * Math.PI * t)], 26);
  }

  // 每六帧重估一次航向。对照画面上的预警、弱点光圈与位置，不读取真假珠、剩余血量或刷怪表。
  const cues = new Set(['convoy', 'rope', 'ferry', 'haul', 'riverSeal', 'pursuit', 'tide', 'lightning', 'bolt', 'arrayEye']);
  let wall, axle, direction = [];
  function fly() {
    direction = [];
    function steer(x, y = 900) {
      if (Math.abs(x - p.x) > 22) direction.push(x < p.x ? 'ArrowLeft' : 'ArrowRight');
      if (Math.abs(y - p.y) > 22) direction.push(y < p.y ? 'ArrowUp' : 'ArrowDown');
    }
    if (w.trial) {
      const s = w.trial;
      if (s.elapsed > .8 && s.resolved < 0) {
        if (s.finale === 'wings') line(s.x-246, s.y-15, s.x+246, s.y-15);
        else if (s.finale === 'names') line(s.x, s.y-175, s.x, s.y+175);
        else circle(s, 130);
      }
      return;
    }
    if (w.bridge) {
      const a = w.bridge.attack;
      if (w.bridge.waiting && w.bridge.time > .8) line(235, 760, 665, 760);
      if (a && a !== wall && a.elapsed >= 1 && line(115, 525, 785, 525)) wall = a;
      return;
    }
    const live = w.enemies.filter(n => !n.dead && n.x > 0 && n.x < 900 && n.y > 0 && n.y < 1200);
    const cue = live.find(n => cues.has(n.data.cue)), d = cue?.data;
    if (d?.cue === 'convoy') {
      const a = d.axle;
      if (a && a !== axle && w.t - a.at > .45 && line(a.left, a.y, a.right, a.y)) axle = a;
    } else if (d?.cue === 'rope') {
      const x = (cue.x + d.boatX) / 2;
      if (cue.age > .6) line(x, cue.y - 100, x, cue.y + 100);
    } else if (d?.cue === 'ferry') return steer(240, 850);
    else if (d?.cue === 'haul') return steer(d.net.endX);
    else if (d?.cue === 'tide') return steer(cue.x, cue.y + 155);
    else if (d?.cue === 'riverSeal') {
      if (cue.age > .6) circle(cue, 100);
    } else if (d?.cue === 'pursuit') {
      if (d.boarding) return steer(cue.x, cue.y);
      const hunter = live.find(n => d.chasers.includes(n));
      if (hunter) { circle(hunter, 80); return steer(hunter.x, 850); }
    } else if (d?.cue === 'bolt') return steer(cue.x, Math.max(cue.y, 760));
    else if (d?.cue === 'lightning') {
      if (d.weakWeapon === 'red') return steer(d.storm === 'link' ? 450 : cue.x + (cue.x < 450 ? 160 : -160));
      if (d.storm === 'link' && cue.age > .6) line(d.lines[0], cue.y, d.lines[1], cue.y);
      if (d.storm === 'seal' && cue.age > .6) circle(cue, 100);
      return steer(d.storm === 'link' ? 450 : cue.x);
    } else if (w.bossE) {
      // 纸龙藏到卷轴后面时，照屏幕的横划箭头逐行除名。笔还没就绪就对准名签射击。
      const row = live.find(n => n.def.sprite === 'pd-register' && n.alpha > 0 && !n.data.decorative);
      if (row) {
        line(row.x-105, row.y, row.x+105, row.y);
        return steer(row.x, 830);
      }
      const marked = live.filter(n => n !== w.bossE && n.alpha > 0 && n.data.weakWeapon && n.data.weakLabel);
      const target = d?.cue === 'arrayEye' ? cue : marked[0];
      if (w.bossE.data.offer) {
        const right = marked.find(n => n.x > 650);
        if (right) circle(right, 105);
      } else if (target) {
        if (target.y > 60 && p.ink > .24) circle(target, 75);
        return steer(target.x, target.y + 240);
      }
      return steer(w.bossE.x, 850);
    }
    steer(450 + 245 * Math.sin(w.t * .86), 930 + 55 * Math.sin(w.t * .7));
  }

  // 把实战时序和升级拿到的时机记在报告内。只统计可见威胁，不干预飞行决策。
  let stage, started, checkpoint, wave;
  const flights = new Set(), lasers = new Set(), crossed = new Set();
  function observe() {
    wave.frames++;
    for (const b of w.bullets.list) {
      if (b.dead || b.x < 0 || b.x > 900 || b.y < 0 || b.y > 1200 || b.age <= b.delay) continue;
      if (!flights.has(b.flightId)) {
        flights.add(b.flightId);
        wave.shots++;
      }
      if (b.y >= 760 && !crossed.has(b.flightId)) {
        crossed.add(b.flightId);
        wave.low++;
      }
    }
    for (const l of w.lasers) if (!lasers.has(l)) { lasers.add(l); wave.beams++; }
    wave.kills = w.kills - wave.start;
  }
  const finalPhases = { SPARROW: 6, MIRAGE: 5, PENG: 2 };
  const stamp = (id = w.currentCheckpoint) => Math.round((frame - started) / 6) / 10 + 's ' + id;
  confirm();
  while (frame < 60 * 1200 && g.state !== 'ending') {
    if (!w.ranked || w.diffId !== 'normal' || w.debugAuto || g.testRun || w.race || w.seekingCheckpoint)
      throw Error('偏离普通正式流程');
    if (g.state === 'playing') {
      if (stage?.stage !== w.stageIndex) {
        started = frame;
        stage = { stage: w.stageIndex, encounters: 0, deaths: [], continues: [], strokes: 0, bombs: 0, choices: [], events: [], waves: [] };
        wave = undefined;
        flights.clear(); crossed.clear(); lasers.clear();
        stages.push(stage);
      }
      if (checkpoint !== w.currentCheckpoint) {
        checkpoint = w.currentCheckpoint;
        if (/^[WE]\d+$/.test(checkpoint)) stage.encounters++;
        else if (checkpoint) stage.events.push(stamp());
        wave = { id:checkpoint, power:p.power, arrows:p.missile, frames:0, shots:0, low:0, beams:0, start:w.kills, kills:0 };
        if (checkpoint) stage.waves.push(wave);
      }
      if (wave) observe();
      if (frame % 6 === 0) fly();
      if (pen && w.brush.active) w.brush.pointerMove(1, ...pen.sample(++pen.i), pen.i === pen.steps);
      if (!w.brush.active) pen = undefined;
      const keys = [...direction];
      if (p.weapon !== 'red') keys.push('Digit1');
      if (p.deathbombT > 0 && p.deathbombT < .3) keys.push('KeyX');
      // 从最后一段血条归零开始测，不能只在保护标志生效后才计时。铜雀撑过时限也会交心。
      const boss = w.bossE;
      const finished = boss && boss.data.phase >= finalPhases[checkpoint] && boss.hp <= 0;
      const handingOver = (finished || w.awaitingSeal) && !w.trial && !w.stageSealed && !p.deathbombT;
      if (handingOver) {
        if (!w.bombBlocked || w.moves.hud.moves.some(m => m.available)) throw Error('亮心前可误放招式 ' + stamp());
        if (frame % 4 === 0) {
          stage.sealLock = (stage.sealLock ?? 0) + 1;
          keys.push('KeyX', 'KeyQ');
        }
      }
      const { alive, bombT, bombs } = p, saved = w.rescued, moves = w.moves.total;
      tick(keys);
      if (handingOver && (p.bombs < bombs || w.moves.total > moves)) throw Error('亮心前误放泼墨或招式 ' + stamp());
      if (alive && !p.alive) stage.deaths.push(stamp());
      if (bombT <= 0 && p.bombT > 0) stage.bombs++;
      // 同一帧可以完成任务并转入下一场遭遇。救援归入步进前的关卡。
      if (saved !== w.rescued) stage.events.push(stamp(checkpoint) + ' 救援 ' + w.rescued);
      if (w.stageSealed && !stage.seal) stage.seal = stamp();
    } else if (g.state === 'growth') {
      const options = data.choices;
      const i = options.findIndex(o => !o.disabled);
      stage.choices.push(options[i]?.id ?? 'skip');
      for (let j = 0; j < i; j++) confirm('ArrowDown');
      confirm(i < 0 ? 'Escape' : 'Enter');
      if (g.state !== 'playing') throw Error('选项未生效 ' + stamp());
    } else if (g.state === 'continue') {
      stage.continues.push(stamp() + ' 清零前 ' + w.score);
      confirm();
      if (g.state !== 'playing') throw Error('续关失败 ' + stamp());
    } else if (g.state === 'results') {
      Object.assign(stage, data.results, { total: w.score, seconds: Math.round((frame - started) / 60),
        expected: g.stages[stage.stage - 1].content.encounters });
      confirm();
      if (g.state === 'results') confirm();
      if (g.state === 'results') throw Error('结算未退出 ' + stamp());
    } else throw Error('意外界面 ' + g.state);
  }
  return { seed, difficulty: w.diffId, ranked: w.ranked, state: g.state, frames: frame, stages,
    ending: g.state === 'ending' ? data : undefined,
    stoppedAt: g.state !== 'ending' ? [stamp(), w.hud(60).boss, w.trial?.title] : undefined };
}
