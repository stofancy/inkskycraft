// 三色武器、追踪矢与天赋的实际输出，打的是不动的靶车。--measure 只记录不断言，--escorts 带满级伙伴。
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {prepareRecording, recordingBrowser} from './record-game.mjs';

const args = process.argv.slice(2);
const target = args[0] && !args[0].startsWith('-') ? args[0] : 'http://127.0.0.1:5173/';
const url = /^(https?|file):/.test(target) ? target : pathToFileURL(target).href;
const escorts = args.includes('--escorts');
const browser = await recordingBrowser();
try {
  const page = await browser.newPage();
  const errors = await prepareRecording(page, url, {width:960,height:720}, {seed:1745, dry:true});
  const output = await page.evaluate(({escorts}) => {
    const g = window.__game, w = g.world, p = w.player, input = g.input;
    const routes = {red:['R1','R4'], blue:['B1','B4'], purple:['T1','T4']};
    const colors = Object.keys(routes);
    const round = x => Math.round(100 * x) / 100;
    input.down = k => k === 'shoot' || k === 'focus';
    w.setDifficulty('normal');
    function arm(color, level, arrows, cards, y) {
      p.autoFire = false;
      p.entering = 0;
      p.invuln = 999;
      p.power = level;
      p.missile = arrows;
      p.setWeapon(color, false);
      p.x = 450;
      p.y = y;
      input.axisX = input.axisY = 0;
      w.rng.s = 1745;
      for (const id of cards) w.progression.talents.set(id, 1);
      if (escorts) {
        w.companions.setTestSelection(null);
        for (const id of ['Q1','Q4']) w.progression.talents.set(id,1);
        for (const member of w.companions.team) member.level = 3;
      }
    }
    const step = n => { for (let i=0; i<n; i++) w.tick(1/60); };
    function line(color, level, arrows, distance, advanced, formation = false) {
      w.newGame();
      w.resetStage();
      w.companions.setTestSelection([]);
      arm(color, level, arrows, advanced ? routes[color] : [], 1020);
      const xs = formation ? [450,245,655,96,804] : [450];
      const tanks = xs.map((x,i) => w.spawn({sprite:'e_chariot', hp:100000, noCollide:true},x,p.y-distance+(i ? 55 : 0)));
      step(90);
      const start = tanks.map(e=>e.hp);
      step(360);
      const dps = tanks.map((e,i)=>(start[i]-e.hp)/6);
      return {color,level,arrows,distance,advanced,main:round(dps[0]),total:round(dps.reduce((a,b)=>a+b,0)),targets:dps.filter(d=>d>0).length};
    }
    const guns = [], wings = [];
    for (const c of colors) {
      for (const d of [300,650]) {
        for (const l of [1,4,8]) guns.push(line(c,l,0,d,false));
        for (const a of [1,2,4]) guns.push(line(c,8,a,d,false));
        guns.push(line(c,8,4,d,true));
      }
      for (const a of [0,1,4]) wings.push(line(c,8,a,600,false,true));
    }
    return {guns,wings,escorts};
  },{escorts});
  assert.deepEqual(errors,[]);
  const file = args.find(a=>a.startsWith('--out='))?.slice(6);
  if (file) await writeFile(file,JSON.stringify(output,null,2)+'\n');
  const {guns,wings} = output;
  if (!args.includes('--measure')) {
    for (const color of ['red','blue','purple']) {
      for (const distance of [300,650]) {
        const row = guns.filter(g=>g.color===color && g.distance===distance);
        const [start,mid,full,first,,arrows,advanced] = row.map(g=>g.main);
        assert.ok(row.every(g=>g.main>0 && g.main<=(escorts ? 70 : 60)), '单体输出异常 '+JSON.stringify(row));
        assert.ok(start<mid && mid<full && full<first && first<arrows && mid<=start*1.35 && full<start*1.5,
          '升级应有收益，数次拾取不能使单体输出飞涨 '+JSON.stringify(row));
        assert.ok(arrows-full<=11 && advanced>=arrows, '追踪矢不应主宰单体输出 '+JSON.stringify(row));
      }
      const [noWing,,all] = wings.filter(g=>g.color===color);
      assert.ok(all.targets===5 && all.total-noWing.total>=30, '多矢应能覆盖五列 '+color);
    }
  }
} finally {
  await browser.close();
}
