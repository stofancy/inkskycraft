// 续战与重试分别通过原生键盘、点击进入。用种好的入幕行囊验证回退，不复制角色和渲染器。
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { setTimeout as delay } from 'node:timers/promises';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewport({width: 1024, height: 768});
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.waitForFunction(() => window.__game?.state === 'title', {timeout: 60000});
  const initial = await page.evaluate(async () => {
    const last = new Promise(resolve => requestAnimationFrame(resolve));
    window.requestAnimationFrame = () => 0;
    await last;
    const g = window.__game, w = g.world, p = w.player;
    window.tick = (n=1) => { for(let i=0; i<n; i++) { g.input.poll(); g.update(1/60); } };
    window.bag = () => ({
      act: w.stageIndex, stage: g.state, lives: p.lives, bombs: p.bombs, weapon: p.weapon, power: p.power,
      ink: p.ink, missile: p.missile, score: w.score, rescued: w.rescued, team: w.companions.team[0].xp,
      talents: [...w.progression.talents], xp: w.progression.brushXP, brush: w.progression.brushLevel,
      claims: [...w.progression.choicesClaimed], pending: w.progression.pendingChoices,
      shop: {...w.shop.state, credits: w.shop.credits}, report: [...g.savedByStage],
    });
    window.fatal = () => {
      p.lives = p.bombs = p.invuln = p.bombT = p.entering = 0;
      p.x = 237; p.y = 804;
      w.shoot(p.x,p.y,0,0,{hard:true});
      tick(); g.render();
      const map = document.querySelector('.scr.on:not([aria-hidden]) .loss-map canvas');
      if (!map || g.state !== 'continue') throw Error('漏失手画面 ' + g.state);
      const pixels = map.getContext('2d').getImageData(0,0,360,480).data;
      return new Set(pixels).size;
    };
    g.onStart();
    g.savedByStage[0] = 2;
    w.addScore(1_340_000);
    Object.assign(p, {bombs: 5, weapon:'blue', power:6, missile:2, ink:.68});
    w.progression.claimChoice(1,1);
    w.progression.offerTalents();
    w.progression.choose('W1');
    w.progression.brushXP = 12;
    w.progression.brushLevel = 2;
    w.companions.team[0].xp = 1;
    w.shop.credits = 4;
    w.shop.state.returnCharges = 2;
    g.startStage(1);
    return bag();
  });
  const choose = async action => {
    await delay(270);
    await page.click('.scr.on:not([aria-hidden]) .mi[data-action="' + action + '"]');
  };
  const record = () => page.evaluate(() => Number(localStorage.getItem('inksky.hiscore.v1')));
  for (let i=0; i<2; i++) {
    const colors = await page.evaluate(() => {
      const w = __game.world;
      w.shop.credits = 0; w.shop.state.returnCharges = 0;
      w.progression.brushXP = 21; w.progression.talents.set('W2', 1);
      if (!w.progression.claimChoice(2,1)) throw Error('重试未归还选牌机会');
      w.companions.team[0].xp = 0;
      w.addScore(2_100_000);
      w.rescued = 1;
      return fatal();
    });
    assert.ok(colors > 35, '截取的失手画面不应为空');
    if (!i) {
      await delay(255);
      await page.keyboard.press('Escape');
      await page.evaluate(() => tick());
    } else await page.evaluate(() => tick(602));
    assert.equal(await page.evaluate(() => __game.state),'gameover');
    assert.equal(await page.$('.scr.on:not([aria-hidden]) .rec') !== null,!i,'平纪录不盖新纪录印');
    assert.equal(await record(),3_440_000);
    await choose('retry-stage');
    assert.deepEqual(await page.evaluate(() => bag()), initial);
  }
  assert.equal(await page.evaluate(() => {
    __game.world.addScore(1_660_000);
    return __game.world.player.lives;
  }), initial.lives+1, '退回入幕分数后可重新挣到 300 万分的命');
  await page.evaluate(() => fatal());
  await choose('continue');
  assert.deepEqual(await page.evaluate(() => {
    const {player,score,progression} = __game.world;
    return [__game.state,score,player.lives,player.alive,progression.has('W1'),player.bombs,player.entering>0];
  }), ['playing',0,2,true,true,3,true]);
  await page.evaluate(() => {
    const g = __game;
    g.onQuitToTitle();
    g.onTestStart({chapter:1,checkpoint:'RAID',bossPhase:1,brushPower:2,bombLevel:1,companions:[],passives:[]});
    tick(); g.world.addScore(9_000_000);
    fatal();
    g.onContinue(false);
  });
  assert.equal(await page.$('.scr.on:not([aria-hidden]) .rec'),null);
  await choose('retry-practice');
  assert.deepEqual(await page.evaluate(()=>{tick(); return [__game.state,__game.world.score,!!__game.world.bridge];}),['playing',0,true]);
  assert.equal(await record(),3_440_000,'演武不写入正式最高分');
  assert.deepEqual(errors,[]);
  console.log('战场截帧、倒计时、键盘结束、续战、两次回到本幕、续命阈值与重试演武通过');
} finally { await browser.close(); }
