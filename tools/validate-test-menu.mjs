// 正式构建验收演武入口、练习内容、重试和最高分隔离。仅使用独立临时浏览器。
// node tools/validate-test-menu.mjs <预览 URL> <证据目录>
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const url = process.argv[2] ?? 'http://127.0.0.1:4173/';
const offline = new URL(url).protocol === 'file:';
const out = resolve(process.argv[3] ?? '.shots/practice');
mkdirSync(out, { recursive: true });
const errors = [];
const report = { url, cases: [], checks: [], errors };
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  pipe: true, headless: true, protocolTimeout: 120000,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required', '--no-first-run'],
});
try {
  const page = await browser.newPage();
  if (offline) await page.setOfflineMode(true);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /INVALID_OPERATION|INVALID_FRAMEBUFFER/.test(m.text())) errors.push(m.text()); });
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  async function boot() {
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__game?.state === 'title', { timeout: 60000 });
    await page.evaluate(async () => {
      const raf = window.requestAnimationFrame;
      const next = new Promise(resolve => raf(resolve));
      window.requestAnimationFrame = () => 0;
      await next;
      window.requestAnimationFrame = raf;
      await document.fonts.ready;
    });
    await delay(300);
  }
  const screen = '.scr.on:not([aria-hidden]) ';
  const selector = key => screen + '[data-practice="' + key + '"]';
  const choose = key => page.$eval(selector(key), e => e.click());
  const change = (key, prev = false) => page.$eval(selector(key) + ' .practice-step:' + (prev ? 'first' : 'last') + '-of-type', e => e.click());
  const title = label => page.$eval(screen + '.title-menu', (menu, label) => {
    const row = [...menu.querySelectorAll('.mi')].find(e => e.querySelector('.ml').textContent === label);
    if (!row) throw Error('找不到标题选项 ' + label);
    row.click();
  }, label);
  async function open(chapter) {
    await page.evaluate(() => window.__game.toTitle());
    await title('演 武');
    await choose('stage-' + Math.min(3, chapter));
    if (chapter === 4) await choose('final');
  }
  const ticks = frames => page.evaluate(frames => {
    const g = window.__game;
    for (let i = 0; i < frames; i++) { g.input.poll(); g.update(1 / 60); }
  }, frames);
  async function key(code) {
    await page.keyboard.down(code); await ticks(1);
    await page.keyboard.up(code); await ticks(1);
  }
  const state = () => page.evaluate(() => {
    const g = window.__game, w = g.world, b = w.enemies.find(e => e.def.boss && !e.dead);
    return {
      state: g.state, chapter: w.stageIndex, checkpoint: w.currentCheckpoint, time: w.t,
      bodyCount: w.contentStats.bodies, score: w.score, hiScore: w.hiScore, saved: localStorage.getItem('inksky.hiscore.v1'),
      boss: b ? { name: b.def.boss.name, phase: b.data.phase, start: b.data.startPhase } : null,
      options: g.testRun, ink: w.player.ink, bombs: w.player.bombs, invuln: w.player.invuln,
      firing: [w.player.weapon, w.player.power, w.player.missile],
      companions: w.hud(60).companions.map(c => c.kind), passives: [...w.progression.talents.keys()],
      brushLevel: w.progression.brushLevel, bombLevel: w.progression.bombLevel, credits: w.shop.credits,
    };
  });
  async function shot(name) {
    await page.evaluate(() => window.__game.render());
    await delay(320);
    await page.screenshot({ path: out + '/' + name + '.png' });
  }
  async function routeShot(size) {
    await shot('practice-' + size);
    const layout = await page.$eval('.practice-screen:not([aria-hidden])', el => ({
      fits: el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
      width: el.scrollWidth, height: el.scrollHeight, text: el.innerText,
    }));
    assert.ok(layout.fits, size + ' ' + JSON.stringify(layout));
    assert.doesNotMatch(layout.text, /测试|尚未实装|待接入/);
  }

  await page.setViewport({ width: 1440, height: 900 });
  await boot();
  report.bundle = await page.evaluate(() => [...document.scripts].map(s => s.src).filter(Boolean));
  if (offline) {
    assert.deepEqual(report.bundle, [], '离线版不可依赖外部脚本');
    assert.ok(await page.evaluate(() => !navigator.onLine &&
      document.getElementById('audio/music/paper.ogg')?.dataset.mime === 'audio/ogg'), '缺少离线版纸龙配乐');
  } else {
    assert.ok(report.bundle.some(s => /\/assets\//.test(s)), '需验收正式构建');
  }
  await title('演 武');
  await routeShot('1440');
  await key('ArrowRight');
  assert.ok(await page.$(selector('W07') + '.on'), '左右切幕直达救舟');
  await key('ArrowRight');
  assert.ok(await page.$(selector('W11') + '.on'), '左右切幕直达引雷');
  await page.setViewport({ width: 1024, height: 768 });
  await routeShot('1024');
  await key('ArrowDown');
  assert.ok(await page.$(selector('W17') + '.on'), '上下选择练习');
  for (const [chapter, count, highlights] of [
    [1, 24, { W11: '供墨双炮', W19: '滚石破盾', W43: '三炮封路' }],
    [2, 32, { W43: '分水口两岸' }],
    [3, 24, { W11: '入阵引雷', W27: '云网右路' }],
  ]) {
    await choose('stage-' + chapter);
    const waves = await page.$eval(selector('wave'), (row, count) => {
      const next = row.querySelector('.practice-step:last-of-type');
      const list = row.closest('.practice-list');
      return Array.from({ length: count + 1 }, (_, i) => {
        if (i) next.click();
        const id = row.dataset.checkpoint;
        const title = row.querySelector('.ml').textContent;
        const mission = list.querySelector('[data-practice="' + id + '"] .ml')?.textContent;
        return { id, title, mission };
      });
    }, count);
    assert.deepEqual(waves.pop(), waves[0], '末波后应回到首波');
    assert.equal(new Set(waves.map(w => w.id)).size, count);
    assert.equal(new Set(waves.map(w => w.title)).size, count, '同幕波次应能通过名称区分');
    for (const { id, title, mission } of waves) {
      assert.match(title, /^\p{Script=Han}{2,5}$/u, id);
      if (mission) assert.equal(title, mission, id + ' 与直达练习同名');
    }
    for (const [id, expected] of Object.entries(highlights)) assert.equal(waves.find(w => w.id === id)?.title, expected, id);
    report.checks.push({ chapter, waves });
  }
  await choose('stage-1');
  await choose('gear');
  const diagram = () => page.$eval(screen + '.firing-preview', e => ({
    title:e.querySelector('b').textContent, note:e.querySelector('p').textContent, views:e.querySelectorAll('svg').length,
    animated:e.querySelectorAll('animate,animateTransform').length,
  }));
  const first = await diagram();
  assert.equal(first.title, '火羽 3 路');
  assert.equal(first.views, 2);
  assert.equal(first.animated, 0, '减动态时射路图不应播放');
  await change('power', true);
  await change('missile', true);
  assert.equal((await diagram()).title, '火羽 11 路 · 追踪矢 8 支');
  await shot('max-feathers');
  await change('weapon');
  assert.match((await diagram()).note, /0\.55 秒/);
  await shot('beam');
  await change('power');
  await change('missile');
  await change('weapon', true);
  assert.deepEqual(await diagram(), first);
  await change('brushPower', true);
  await change('bombLevel');
  for (const name of ['god', 'fullInk', 'fullBombs', 'chiyan', 'laodun', 'moyuan']) await choose(name);
  assert.equal(await page.$eval(selector('moyuan'), el => el.getAttribute('aria-pressed')), 'false', '至多两名伙伴');
  await shot('gear');
  await choose('talents');
  const skills = ['R1', 'T4', 'W1', 'W2', 'W3', 'W4'];
  for (const id of skills) await choose(id);
  await shot('talents');
  await key('Escape');
  await key('Escape');
  for (let i = 0; i < 24 && await page.$eval(selector('wave'), e => e.dataset.checkpoint) !== 'E08'; i++) await change('wave');
  await choose('wave');
  await ticks(90);
  const bellRank = () => page.evaluate(() => window.__game.world.enemies
    .filter(e => !e.dead && e.data.contentRole === 'normal')
    .map(e => [e.data.encounter, e.def.sprite, e.data.row ?? null]));
  const row = i => Array.from({ length: 5 }, (_, j) => [18, j % 2 ? 'e_swallow' : 'e_hornet', i]);
  assert.equal((await state()).bodyCount, 6, 'E08 前排先到，后排尚未进场');
  assert.deepEqual(await bellRank(), [[18, 'e_bellboat', null], ...row(0)]);
  await ticks(30);
  let s = await state();
  assert.equal(s.chapter, 1);
  assert.equal(s.checkpoint, 'E08');
  assert.equal(s.bodyCount, 11, 'E08 第二排五架僚机跟进');
  const secondRow = (await bellRank()).filter(([, , i]) => i === 1);
  assert.deepEqual(secondRow, row(1), '后排仍受本轮钟舟指挥');
  assert.equal(s.score, 0, '跳过前段无击杀分');
  assert.deepEqual(s.companions, ['chiyan', 'laodun']);
  assert.deepEqual(s.passives, skills);
  assert.equal(s.brushLevel, 5);
  assert.deepEqual(s.firing, ['red',1,0]);
  assert.equal(s.bombLevel, 2);
  await page.evaluate(() => { const p = window.__game.world.player; p.ink = .1; p.bombs = p.invuln = 0; });
  await ticks(1);
  s = await state();
  assert.ok(s.ink > .99 && s.bombs === 7 && s.invuln > .9);
  report.cases.push(s);
  await shot('ch1-e08');
  await page.evaluate(() => {
    const w = window.__game.world;
    w.addScore(765432);
    w.shop.credits = 5;
    w.progression.brushLevel = 1;
    w.progression.bombLevel = 4;
  });
  assert.equal((await state()).hiScore, 0, '练习分数不能成为本地最高分');
  await key('Escape');
  await shot('retry');
  await page.click(screen + '[data-action="retry-practice"]');
  await ticks(2);
  const retry = await state();
  assert.equal(retry.state, 'playing');
  assert.ok(retry.time < .1 && retry.credits === 0 && retry.score === 0);
  for (const prop of ['chapter', 'checkpoint', 'options', 'passives', 'companions', 'brushLevel', 'bombLevel']) {
    assert.deepEqual(retry[prop], s[prop], '重试未恢复 ' + prop);
  }
  await page.evaluate(() => { const g = window.__game; g.world.recordRescue(3); g.toResults(g.stages[0]); });
  assert.equal((await state()).saved, null, '练习结算不写入纪录');
  await page.evaluate(() => window.__game.onResultsDone());
  assert.equal((await state()).state, 'title', '练习结算不进入下一幕');
  assert.deepEqual(await page.evaluate(() => window.__game.savedByStage), [0, 0, 0]);
  report.checks.push('波次、伙伴、招式、等级、资源与暂停重试；结算无正式进度');

  const missions = [
    [1, 'RAID', 'raid'], [1, 'BRIDGE', 'bridge'], [1, 'BRUSH', 'cut'],
    [2, 'W07', 'rope'], [2, 'W23', 'ferry'], [2, 'W39', 'riverSeal'], [2, 'W55', 'pursuit'],
    [3, 'W11', 'single'], [3, 'W17', 'fork'], [3, 'W23', 'link'], [3, 'W31', 'relay'], [3, 'W45', 'seal'],
  ];
  for (const [chapter, id, cue] of missions) {
    await open(chapter);
    await choose(id);
    await ticks(12);
    const s = await state();
    assert.equal(s.chapter, chapter);
    assert.equal(s.checkpoint, id);
    assert.ok(await page.evaluate(cue => {
      const w = window.__game.world;
      return !!(cue === 'raid' ? w.bridge : w.trial?.kind === cue ||
        w.enemies.some(e => !e.dead && (e.data.storm === cue || e.data.cue === cue)));
    }, cue), '未直达练习 ' + cue);
    if (chapter === 1) assert.equal(s.bodyCount, 0);
    report.checks.push({ chapter, id, cue });
  }

  const bosses = [
    [1, 'SERPENT', 1, 6], [1, 'SERPENT', 2, 5], [1, 'SERPENT', 3, 5],
    [1, 'SPARROW', 3, 11], [2, 'MIRAGE', 1, 6],
    [1, 'SERPENT'], [1, 'SPARROW'], [2, 'PAGODA'], [2, 'MIRAGE'],
    [3, 'LEIGONG'], [3, 'KUN'], [3, 'PENG'], [4, 'KUN'], [4, 'PENG'],
  ];
  for (const [chapter, id, phase, seconds] of bosses) {
    await open(chapter);
    const last = await page.$eval(selector(id) + ' .ms', el => Number(el.textContent.match(/\/\s*(\d+)/)[1]));
    if (!phase) await change(id, true);
    else for (let i = 1; i < phase; i++) await change(id);
    if (id === 'SERPENT') {
      const names = ['巡检', '钩船', '查封令', '失控'];
      assert.equal(last, names.length, '纸龙四段都应在演武入口可选');
      assert.equal(await page.$eval(selector(id) + ' .ml', el => el.textContent),
        '纸龙 · ' + names[(phase ?? last) - 1], '演武入口应显示实际招式');
    }
    if (id === 'SPARROW' && phase === 3) {
      await choose('gear');
      await choose('back');
      assert.ok(await page.$(selector(id) + '.on'), '演武准备后仍选中原阶段');
    }
    await choose(id);
    // 跳段结束以首领入场为准。纸龙的爪被击破后，弹幕会化金，六秒时已可能有本段拾取分。
    const score = await page.evaluate(frames => {
      const g = window.__game, w = g.world;
      const initial = w.score;
      let entry, gold = 0;
      const pickup = w.pickup;
      w.pickup = function (item) {
        if (entry && item.kind === 'gold') gold += Math.floor(100 * this.multiplier);
        return pickup.call(this, item);
      };
      try {
        for (let i = 0; i < frames; i++) {
          g.input.poll(); g.update(1 / 60);
          if (!entry) {
            const b = w.enemies.find(e => e.def.boss && !e.dead);
            if (b) entry = { checkpoint: w.currentCheckpoint, phase: b.data.phase, score: w.score };
          }
        }
        return { initial, entry, gold };
      } finally {
        w.pickup = pickup;
      }
    }, 60 * (seconds ?? (id === 'MIRAGE' ? 11 : 8)));
    const s = await state();
    assert.equal(score.initial, 0, id + ' 演武开局不继承旧分');
    assert.deepEqual(score.entry, { checkpoint: id, phase: phase ?? last, score: 0 }, id + ' 直达所选阶段且不结算前段');
    assert.equal(s.chapter, chapter);
    assert.equal(s.checkpoint, id);
    assert.equal(s.boss?.start, phase ?? last, id);
    assert.equal(s.boss?.phase, phase ?? last, id);
    assert.equal(s.bodyCount, 0, '首领入口不应生成先前波次');
    assert.equal(s.score, score.gold, id + ' 此段应只有入场后实际拾取的化金分');
    assert.equal(s.hiScore, 0, id + ' 演武所得不记入最高分');
    if (phase) await shot('ch' + chapter + '-' + id.toLowerCase() + '-p' + phase);
    report.cases.push({ ...s, scoreCheck: score });
    if (id === 'SPARROW' && phase === 3) {
      await key('Escape');
      await delay(260);
      await key('ArrowDown');
      assert.ok(await page.$(screen + '[data-action="retry-practice"].on'));
      await key('Enter');
      await ticks(60 * 6);
      const retry = await state();
      assert.equal(retry.boss?.start, phase, '重试直达原首领阶段');
      assert.equal(retry.boss?.phase, phase);
      assert.ok(retry.time < s.time);
      report.checks.push('演武准备、键盘重试保留铜雀第三阶段');

      // 换装前取消不会改写重试点，确认才替换演武配置。上下移动和确认键仍可达。
      const edit = screen + '[data-action="edit-practice"]';
      await key('Escape');
      await delay(260);
      await key('ArrowDown'); await key('ArrowDown');
      assert.ok(await page.$(edit + '.on'));
      await key('Enter');
      await change('weapon', true);
      await choose('talents'); await choose('T1');
      await key('Escape'); await key('Escape');
      assert.ok(await page.$(edit + '.on'));
      assert.deepEqual((await state()).options, retry.options, '取消换装不应修改演武');
      await delay(260);
      await page.click(edit);
      assert.match((await diagram()).title, /火羽 6 路/);
      await key('ArrowLeft');
      for (let i=0; i<3; i++) await change('power');
      await change('missile');
      assert.equal((await diagram()).title,'雷弧锁 2 敌 · 追踪矢 2 支');
      await shot('rearm');
      await choose('apply');
      assert.deepEqual((await state()).firing, ['purple',4,1]);
      await ticks(60*5);
      const again = await state();
      assert.equal(again.checkpoint, 'SPARROW');
      assert.equal(again.boss.start, 3);
      assert.deepEqual(again.options.passives, skills);
      await page.evaluate(() => Object.assign(__game.world.player, {power:2, weapon:'red', missile:0}));
      await key('Escape');
      await delay(260);
      await page.click(screen + '[data-action="retry-practice"]');
      assert.deepEqual((await state()).firing, ['purple',4,1]);
      report.checks.push('换装预览、取消与同段重开，后续重试沿用新行装');
      // 后续段沿用开头的配置，避免改变原来的伤害和时序。
      await key('Escape'); await delay(260); await page.click(edit);
      await change('weapon');
      for (let i=0; i<3; i++) await change('power',true);
      await change('missile',true); await choose('apply');
      assert.deepEqual((await state()).firing, ['red',1,0]);
    }
  }
  await page.evaluate(() => { const g = window.__game; g.world.addScore(500000); g.toGameOver(); });
  assert.equal((await state()).saved, null, '演武失败不写入纪录');
  await page.evaluate(() => window.__game.onQuitToTitle());
  await title('开 始');
  await ticks(30);
  s = await state();
  assert.equal(s.options, null);
  assert.deepEqual(s.firing, ['red',1,0]);
  assert.equal(s.chapter, 1);
  assert.equal(s.companions.length, 4);
  assert.deepEqual(s.passives, []);
  assert.ok(s.ink < 1 && s.bombs < 7 && s.brushLevel === 1 && s.bombLevel === 1);
  await key('Escape');
  assert.equal(await page.$(screen + '[data-action="retry-practice"]'), null);
  assert.equal(await page.$(screen + '[data-action="edit-practice"]'), null);
  await page.evaluate(() => { const g = window.__game; g.world.addScore(12345); g.onQuitToTitle(); });
  assert.equal((await state()).saved, '12345', '正式局仍可保存纪录');
  await title('演 武');
  await choose('stage-1');
  await choose('BRIDGE');
  await ticks(5);
  await page.evaluate(() => window.__game.world.addScore(98765));
  await key('Escape');
  await delay(300);
  await page.click(screen + '[data-action="quit"]');
  await page.click(screen + '[data-action="quit"]');
  s = await state();
  assert.equal(s.state, 'title');
  assert.equal(s.hiScore, 12345);
  assert.equal(s.saved, '12345');
  report.checks.push('正式开局清除练习配置；演武失败、暂停退出保留正式纪录');

  // 四式必须能从菜单学会，不借助无敌、战斗强化和调试用的瞬移。
  const reply=id=>screen+'[data-reply="'+id+'"]';
  const retryReply=screen+'[data-action="retry-practice"]';
  async function replyResult(count,next) {
    const book=await page.$eval(screen+'.reply-book',el=>({
      stamps:el.querySelectorAll('.reply-card em').length,
      selected:el.querySelector('.reply-card.on')?.dataset.reply ?? 'back',
      missed:!!el.querySelector('.reply-note.missed'),
      note:el.querySelector('.reply-note').textContent,
      motion:el.querySelectorAll('animate,animateTransform').length,
      complete:el.querySelector('header b').textContent,
    }));
    assert.equal(book.stamps,count,book.note);
    assert.equal(book.selected,next,book.note);
    assert.equal(book.missed,count===0);
    assert.equal(book.motion,0,'减动态选项下招图应静止');
    if(count===4) assert.equal(book.complete,'四式全成');
    assert.deepEqual(await page.evaluate(()=>[__game.testRun,!!__game.world.reply,__game.world.player.autoFire]),[null,false,true]);
    assert.equal((await state()).saved,'12345');
  }
  const holdKey=async (code,n)=>{
    await page.keyboard.down(code); await ticks(n); await page.keyboard.up(code);
  };
  await open(1);
  await choose('replies');
  await shot('replies');
  await key('Enter');
  await ticks(267);
  assert.equal((await state()).state,'playing','失手时应该留在战场看弹路');
  await shot('reply-hit');
  await ticks(100);
  await replyResult(0,'fox');
  await shot('reply-missed');
  await key('Enter');
  await ticks(75);
  await key('Escape');
  await delay(275);
  assert.equal(await page.$(screen+'[data-action="edit-practice"]'),null);
  assert.match(await page.$eval(retryReply,e=>e.textContent),/重练本式/);
  await page.click(retryReply);
  await ticks(101);
  assert.deepEqual((await state()).firing,['red',1,0]);
  assert.deepEqual(await page.evaluate(()=>[__game.world.reply.id,__game.world.player.firing]),['fox',false]);
  await shot('reply-fox');
  await page.keyboard.down('KeyC');
  await holdKey('ArrowRight',17);
  await page.keyboard.up('KeyC');
  await ticks(155);
  await replyResult(1,'mirror');
  await delay(275);
  await page.evaluate(()=>{
    const g=__game;
    const frames=n=>{while(n-->0){g.input.poll();g.update(1/60)}};
    const pad={connected:true,axes:[0,0],buttons:Array.from({length:17},()=>({value:0}))};
    Object.defineProperty(navigator,'getGamepads',{value:()=>[pad],configurable:true});
    try{
      frames(3);
      pad.buttons[0].value=1;frames(2);
      pad.buttons[0].value=0;frames(92);
      pad.buttons[7].value=1;pad.axes[0]=1;frames(19);
      pad.buttons[7].value=pad.axes[0]=0;frames(155);
    } finally {delete navigator.getGamepads;}
  });
  await replyResult(2,'drum');
  await delay(285);
  await key('Enter');
  await ticks(74);
  await holdKey('ArrowUp',62);
  await holdKey('ArrowRight',4);
  await shot('reply-drum');
  await ticks(30);
  await key('ShiftLeft');
  await ticks(85);
  await replyResult(3,'coil');
  await page.$eval(reply('coil'),el=>el.click());
  await ticks(94);
  await page.keyboard.down('KeyC');
  await holdKey('ArrowRight',32);
  await page.keyboard.up('KeyC');
  await ticks(125);
  await replyResult(4,'back');
  await shot('reply-complete');
  await choose('reply-back');
  assert.ok(await page.$(selector('replies')+'.on'));
  report.checks.push('四式实操、失手再战、暂停重练与手柄接镜瓣；成绩和自动射击未变');

  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await boot();
  await title('演 武');
  await page.tap(selector('stage-3'));
  await routeShot('390');
  await page.tap(selector('replies'));
  await shot('replies-390');
  const [sx,sy]=await page.$eval(reply('mirror'),el=>{
    const r=el.getBoundingClientRect();
    return [r.left+r.width/2,r.top+r.height/2];
  });
  await page.touchscreen.touchStart(sx,sy);
  await page.touchscreen.touchMove(sx-32,sy);
  await page.touchscreen.touchMove(sx,sy);
  await page.touchscreen.touchEnd();
  assert.ok(await page.$(reply('mirror')), '在招式卡上滑动后松手不应开战');
  await page.tap(reply('mirror'));
  await ticks(99);
  await page.evaluate(()=>__game.r.resize());
  await shot('reply-mirror-390');
  const rect=await page.evaluate(()=>__game.r.playCss);
  const hit=x=>[rect.x+x*rect.w/900,rect.y+626*rect.h/1200];
  await page.touchscreen.touchStart(...hit(193));
  for(let i=1;i<=12;i++){
    await page.touchscreen.touchMove(...hit(193+17*i));
    await ticks(2);
  }
  await page.touchscreen.touchEnd();
  await ticks(180);
  await replyResult(1,'fox');
  await page.tap(selector('reply-back'));
  assert.ok(await page.$(selector('replies')+'.on'), '画完墨线立即点返回，应回到接弹四式入口');
  await page.tap(selector('gear'));
  await page.tap(selector('weapon') + ' .practice-step:last-of-type');
  await page.tap(selector('power') + ' .practice-step:first-of-type');
  await page.tap(selector('missile') + ' .practice-step:first-of-type');
  assert.equal((await diagram()).title,'光束贯穿 · 追踪矢 8 支');
  await shot('gear-390');
  assert.ok(await page.$eval(screen + '.gear', el => el.scrollWidth<=el.clientWidth+1));
  await page.tap(selector('back'));
  await page.tap(selector('W11'));
  await ticks(3);
  assert.equal((await state()).checkpoint, 'W11', '手机轻触直达引雷');
  assert.deepEqual((await state()).firing, ['blue',8,4]);
  await page.evaluate(()=>__game.onPause());
  await delay(280);
  await page.tap(screen + '[data-action="edit-practice"]');
  await page.tap(selector('weapon') + ' .practice-step:last-of-type');
  await shot('rearm-390');
  await page.tap(selector('apply'));
  assert.deepEqual((await state()).firing, ['purple',8,4]);
  await page.evaluate(()=>__game.onQuitToTitle());
  await title('开 始'); await ticks(3);
  assert.deepEqual((await state()).firing, ['red',1,0], '换装不能带入主线');
  assert.deepEqual(errors, []);
  report.status = 'passed';
} catch (e) {
  report.status = 'failed';
  report.failure = String(e);
  throw e;
} finally {
  writeFileSync(out + '/validation.json', JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}
console.log(JSON.stringify({ status: report.status, cases: report.cases.length, checks: report.checks.length, errors, out }));
