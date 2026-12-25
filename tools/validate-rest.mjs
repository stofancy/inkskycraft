// 用法：CHROME_PATH=... node tools/validate-rest.mjs [Vite 开发或预览 URL]
// 用真实按键和标准手柄模拟输入。固定帧推进，覆盖菜单返回后首帧的泼墨缓冲。
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:5173/');
url.search = '?stage=2&diff=normal';
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required', '--no-first-run'],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({ width: 1440, height: 900 });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  // 避免开发服务的热更新在同次输入序列里重载游戏。
  await page.setRequestInterception(true);
  page.on('request', req => new URL(req.url()).pathname.endsWith('/@vite/client')
    ? req.respond({ contentType: 'text/javascript', body: 'export {};' }) : req.continue());
  await page.goto(url.href, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game?.state === 'playing', { timeout: 60000 });
  await page.evaluate(async () => {
    const frame = new Promise(resolve => requestAnimationFrame(resolve));
    window.requestAnimationFrame = () => 0;
    await frame;
    const pad = {
      id: 'standard', index: 0, connected: true, mapping: 'standard', axes: [0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
    window.step = (n = 1) => {
      const g = window.__game;
      for (let i = 0; i < n; i++) {
        g.input.poll();
        g.update(1 / 60);
      }
    };
  });

  const status = () => page.evaluate(() => {
    const g = window.__game, w = g.world;
    return {
      state: g.state, label: w.restLabel, bombs: w.player.bombs, bombT: w.player.bombT,
      credits: w.shop.credits, purchases: w.shop.state.purchases, goods: w.shop.offers.map(o => o.id),
      learned: [...w.progression.talents.keys()], pending: w.progression.pendingChoices,
      offers: w.progression.offers.map(o => o.id),
    };
  });
  async function tap(key) {
    const pad = typeof key === 'number';
    if (!pad) await page.keyboard.down(key);
    await page.evaluate(button => {
      if (typeof button === 'number') navigator.getGamepads()[0].buttons[button] = { pressed: true, value: 1 };
      window.step(3); // 同一次按住覆盖菜单帧及之后两个战斗帧。
    }, key);
    if (!pad) await page.keyboard.up(key);
    const device = await page.evaluate(button => {
      if (typeof button === 'number') navigator.getGamepads()[0].buttons[button] = { pressed: false, value: 0 };
      window.step();
      return window.__game.input.device;
    }, key);
    assert.equal(device, pad ? 'gamepad' : 'keyboard');
  }

  const screen = '.scr.on:not([aria-hidden])';
  const inventory = '[data-action="inventory"]';
  const quit = '[data-action="quit"]';
  const backKeys = ['KeyX', 'Escape', 1]; // 标准手柄 B

  // 跟随实际焦点走一圈，键盘或手柄均不假设按钮顺序、卡数和默认选项。
  async function activate(selector, pad = false, name = '') {
    const count = await page.$eval(screen, el => el.querySelectorAll('.mi,.choice-card,[data-action]').length);
    for (let i = 0; i < count; i++) {
      const ready = await page.$eval(screen, (el, selector, name) =>
        [...el.querySelectorAll(selector)].some(row => row.classList.contains('on')
          && row.checkVisibility() && row.innerText.includes(name)), selector, name);
      if (ready) return tap(pad ? 0 : 'Enter');
      await tap(pad ? 13 : 'ArrowDown');
    }
    assert.fail(`菜单无法选中 ${selector} ${name}`);
  }

  async function openShop(seed = false) {
    await page.evaluate(seed => {
      const w = window.__game.world;
      w.resetStage();
      w.newGame();
      if (seed) {
        w.progression.claimChoice(w.stageIndex, 1);
        w.progression.offerTalents();
        if (!w.progression.choose('W1')) throw Error('无法取得首店配套笔法');
      }
      w.contentStats.milestones = 1;
      w.root.run(w.milestone('补给'));
      window.step();
    }, seed);
    await delay(530); // 选招和行商页弹出后 500ms 内不收输入。
    const s = await status();
    assert.equal(s.state, 'growth');
    assert.ok(s.goods.length && s.credits && s.bombs && s.bombT === 0, JSON.stringify(s));
    return s;
  }

  async function checkDetails(before, back) {
    const expanded = () => page.$eval(`${screen} ${inventory}`, el => el.getAttribute('aria-expanded'));
    assert.equal(await expanded(), 'false');
    await activate(inventory, back === 1);
    assert.equal(await expanded(), 'true');
    const { contents, names } = await page.$eval(`${screen} .inventory-book`, el => {
      const w = window.__game.world;
      return {
        contents: el.checkVisibility({ visibilityProperty: true }) ? el.innerText : '',
        names: [...w.progression.passiveHud().map(o => o.name), ...w.shop.carried],
      };
    });
    assert.ok(contents.trim(), '展开详情后内容可见');
    for (const name of names) assert.ok(contents.includes(name), `详情缺少 ${name}，实见 ${contents}`);
    await tap(back);
    assert.deepEqual(await status(), before, `${back} 首次返回只应关闭详情`);
    assert.equal(await expanded(), 'false');
    assert.equal(await page.$eval(screen, el => !!el.querySelector('.inventory-book')?.checkVisibility()), false);
  }

  // 用正式候选核对实际焦点。排序不能漏牌、改轮换记录或把已用一笔标为尚未触发。
  const recommend = options => page.evaluate((screen, { stage = 1, weapon = 'red', brush = 'W1', uses = 1, pick, bombs = 3 }) => {
    const g = window.__game, w = g.world, p = w.progression, originalStage = w.stageIndex;
    const selected = offers => {
      const cards = [...document.querySelectorAll(screen + ' .choice-card')];
      const ids = cards.map(el => offers.find(o => o.name === el.querySelector('strong').textContent)?.id);
      if (ids.length !== offers.length || !offers.every(o => ids.includes(o.id))) throw Error('展示与候选不一致');
      if (cards.some(el => el.innerText.includes('尚未触发'))) throw Error('出手次数显示错误');
      return ids[cards.findIndex(el => el.matches('.on[aria-disabled="false"]'))];
    };
    w.resetStage();
    w.newGame();
    w.stageIndex = stage;
    p.claimChoice(stage, 1);
    p.offerTalents();
    if (!p.choose(brush)) throw Error('首轮缺少笔法');
    for (let i = 0; i < uses; i++) p.trigger(brush, 0);
    w.player.weapon = weapon;
    w.growthChoice(2).next();
    const talent = selected(p.offers);
    if (p.offers[0].id !== 'W4') throw Error('展示排序改写了成长记录');
    g.onChoice(pick ?? talent);
    if (!p.has(pick ?? talent)) throw Error('原有选项无法学习');
    w.player.bombs = bombs;
    w.contentStats.milestones = 1;
    w.milestone('补给').next();
    const supply = selected(w.shop.offers);
    if (stage === 2) {
      // 首店花两券，第二站只剩三券。泼墨用尽也不能默认选中四券的潮生套装。
      g.onChoice(supply);
      w.player.bombs = 0;
      w.contentStats.milestones = 3;
      w.milestone('补给').next();
      if (!w.shop.offers.some(o => o.id === 'bomb-kit' && o.cost > w.shop.credits)
          || !selected(w.shop.offers)) throw Error('券不足时默认选中了不可购买的补给');
    }
    g.onChoice('skip');
    w.stageIndex = originalStage;
    return [talent, supply];
  }, screen, options);
  assert.deepEqual(await recommend({ bombs: 0 }), ['R1', 'tide-flask'], '只跟过一次车队示范，优先主炮和泼墨');
  assert.deepEqual(await recommend({ brush: 'W2', weapon: 'blue', pick: 'W4' }), ['B1', 'seal-pin'], '主动进阶保留配套推荐');
  assert.equal((await recommend({ weapon: 'purple' }))[0], 'T1', '换色按当前主炮推荐');
  assert.deepEqual(await recommend({ uses: 2 }), ['W4', 'return-scroll'], '再次运笔后优先进阶');
  assert.deepEqual(await recommend({ uses: 2, bombs: 0 }), ['W4', 'tide-flask'], '常用笔法也能及时补泼墨');
  assert.deepEqual(await recommend({ stage: 2 }), ['W4', 'return-scroll'], '第二幕出手一次不再当作示范');

  const first = await openShop();
  await tap('KeyX');
  assert.deepEqual(await status(), { ...first, state: 'playing', label: '', goods: [] }, 'X 保留券离店，战斗首帧不能误耗泼墨');
  await tap('KeyX');
  assert.equal((await status()).bombs, first.bombs - 1, '回到战斗后重新按 X 仍可泼墨');
  for (const back of backKeys) {
    const shop = await openShop();
    await checkDetails(shop, back);
    await tap(back);
    assert.deepEqual(await status(), { ...shop, state: 'playing', label: '', goods: [] }, `${back} 离店保留券和泼墨`);
  }

  // 按实际商品名采购已学笔法的配套道具，再去选下一张牌。
  const shop = await openShop(true);
  const item = await page.evaluate(() => window.__game.world.shop.offers.find(o => o.id === 'return-scroll'));
  assert.ok(item && item.cost <= shop.credits, '配套消耗品在售且可购买');
  const selected = () => page.$eval(screen + ' .choice-card.on strong', el => el.textContent);
  assert.notEqual(await selected(), item.name, '回斩从未出手时首选可直接生效的补给');
  await activate('.choice-card', true, item.name);
  assert.deepEqual(await status(), { ...shop, state: 'playing', label: '', goods: [],
    credits: shop.credits - item.cost, purchases: shop.purchases + 1 }, '手柄 A 仅购买一件');
  const carried = await page.evaluate(() => {
    const w = window.__game.world;
    w.root.run(w.growthChoice(2));
    window.step();
    return w.shop.carried;
  });
  assert.ok(carried.some(name => name.includes(item.name)), JSON.stringify(carried));
  await delay(530);
  const growth = await status();
  assert.ok(growth.state === 'growth' && growth.pending === 1 && growth.offers.length);
  assert.equal(await selected(), '双路火羽', '未出手的笔法可选，默认先强化当前主炮');
  assert.ok(await page.$eval(screen, el => el.innerText.includes('回笔再斩 · 尚未触发')));
  for (const back of backKeys) {
    await checkDetails(growth, back);
    await tap(back);
    assert.deepEqual(await status(), growth, `${back} 无法跳过成长或刷新候选`);
  }
  await activate('.choice-card:not([aria-disabled="true"])');
  const playing = await status();
  const chosen = playing.learned.find(id => !growth.learned.includes(id));
  assert.ok(growth.offers.includes(chosen), '选中本轮提供的成长');
  assert.deepEqual(playing, { ...growth, state: 'playing', label: '', pending: 0, offers: [],
    learned: [...growth.learned, chosen] }, '只学一招后继续战斗');

  await tap(9); // Start
  await delay(260);
  const paused = { ...playing, state: 'paused' };
  assert.deepEqual(await status(), paused);
  assert.deepEqual(await page.evaluate(() => window.__game.world.shop.carried), carried, '选牌后保留携带道具及余量');
  await checkDetails(paused, 1);
  const quitText = () => page.$eval(`${screen} ${quit}`, el => el.innerText);
  const original = await quitText();
  const start = await page.evaluate(() => performance.now());
  await activate(quit, true);
  assert.deepEqual(await status(), paused, '暂停第一次回标题需确认');
  assert.notEqual(await quitText(), original, '回标题确认提示已出现');
  await tap(1);
  assert.deepEqual(await status(), playing, 'B 恢复战斗不误耗泼墨');
  await tap('Escape');
  await delay(260);
  assert.equal(await quitText(), original, '再次暂停时显示初始提示');
  await activate(quit);
  assert.ok(await page.evaluate(t => performance.now() - t < 2500, start), '需在上次确认期限内完成复测');
  assert.deepEqual(await status(), paused, '新一次暂停需重新确认回标题');
  await tap('Enter');
  assert.equal((await status()).state, 'title', '同次暂停再次确认可回到标题');
  assert.deepEqual(errors, []);
  console.log('通过：X / Esc / 模拟手柄 B 详情返回、离店保留券和泼墨、采购、成长必选、暂停行囊与回标题二次确认。');
} finally {
  await browser.close();
}
