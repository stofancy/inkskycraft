// 实际战场遮罩和演武脚本。--measure 只记录旧版，--sweep 遍历可直接交战的首领阶段。
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {prepareRecording, recordingBrowser} from './record-game.mjs';

const args = process.argv.slice(2);
const target = args[0] && !args[0].startsWith('-') ? args[0] : 'http://127.0.0.1:5173/';
const url = /^(https?|file):/.test(target) ? target : pathToFileURL(target).href;
const sweep = args.includes('--sweep');
const escorts = args.includes('--escorts');
const browser = await recordingBrowser();
try {
  const page = await browser.newPage();
  const errors = await prepareRecording(page, url, {width:960,height:720}, {seed:1745, dry:true});
  const output = await page.evaluate(({sweep,escorts}) => {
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
    // 固定输入，允许首领自身的风、潮、引力生效。另可用 --escorts 加入满级前锋阵。
    function practice(chapter, checkpoint, bossPhase, color, y, early = false, follow = false) {
      g.toTitle();
      g.onTestStart({chapter,checkpoint,bossPhase,god:false,fullInk:false,fullBombs:false,
        brushPower:1,bombLevel:1,companions:[],passives:[]});
      if (early) arm(color,4,1,[],y);
      else arm(color,8,4,routes[color],y);
      for (let i=0; i<720 && !(w.bossE && w.bossPhaseLimit); i++) step(1);
      const e = w.bossE;
      if (!e || !w.bossPhaseLimit || e.data.phase !== bossPhase) {
        throw Error([checkpoint,bossPhase,e?.data.phase,w.bossPhaseLimit,w.t].join(' / '));
      }
      const at = w.t, limit = w.bossPhaseLimit, hp = e.maxHp;
      let first = null, peak = 0, atFive = null;
      for (let i=0; i<3600 && e.hp>0 && w.bossPhaseLimit && e.data.phase===bossPhase; i++) {
        // 超时的开局再试一次，只横移。找亮节、供墨桩，见青桩就诱铜雀撞桩。
        if (follow && i%6===0) {
          const live=w.enemies.filter(n=>!n.dead && n.alpha>.4 && n.y>20 && n.y<p.y);
          const mark=live.find(n=>n.data.weakLabel==='供墨桩' && w.targetable(n))
            ?? live.find(n=>n.def.sprite==='s2_node' && n.data.weakWeapon==='blue' && n.data.decorative)
            ?? live.find(n=>n.data.paperOpen && w.targetable(n)) ?? e;
          input.axisX=Math.abs(mark.x-p.x)>14 ? Math.sign(mark.x-p.x) : 0;
        }
        step(1);
        const hot = w.bulletCount() + w.lasers.length;
        if (hot && first === null) first = round(w.t-at);
        peak = Math.max(peak,hot);
        if (atFive===null && w.t-at>=5) atFive=round(e.hp/hp);
      }
      const t=round(w.t-at);
      return {checkpoint,bossPhase,color,y,hp,limit,t,broken:e.hp<=0,first,peak,atFive};
    }
    const phases = sweep ? [[1,'SERPENT',[1,2,3,4]],[1,'SPARROW',[1,2,3,4,5,6]],
      [2,'PAGODA',[1,2,3]],[2,'MIRAGE',[1,2,3,4,5]],[3,'LEIGONG',[1,2]],[3,'KUN',[1,2,4]],[3,'PENG',[1,2]]]
      : [[1,'SPARROW',[1,3,6]],[2,'MIRAGE',[1]],[3,'LEIGONG',[2]],[3,'KUN',[4]]];
    const bosses = [], opening = [];
    for (const [ch,id,nums] of phases) for (const n of nums) {
      for (const color of colors) for (const y of sweep ? [690,990] : [840]) {
        bosses.push(practice(ch,id,n,color,y));
        // 拾了三次火力、一次追踪矢的第一幕。和满级用同一位置，不搭配天赋。
        if (ch===1 && !escorts) opening.push(practice(ch,id,n,color,y,true));
      }
    }
    const retries=sweep ? opening.filter(r=>!r.broken)
      .map(r=>practice(1,r.checkpoint,r.bossPhase,r.color,r.y,true,true)) : [];
    return {guns,wings,bosses,opening,retries,escorts};
  },{sweep,escorts});
  assert.deepEqual(errors,[]);
  const file = args.find(a=>a.startsWith('--out='))?.slice(6);
  if (file) await writeFile(file,JSON.stringify(output,null,2)+'\n');
  const {guns,wings,bosses} = output;
  const clear = bosses.filter(b=>b.broken), instant = clear.filter(b=>b.t<=5);
  const seconds = clear.map(b=>b.t).sort((a,b)=>a-b);
  const median = (seconds[(seconds.length-1)>>1]+seconds[seconds.length>>1])/2;
  console.log(escorts?'满级前锋阵':'单机', '5 秒内击破',instant.length,'/',bosses.length,
    '计时内击破',clear.length,'击破耗时中位数',median.toFixed(2));
  if (output.opening.length) {
    const rows=output.opening, kill=rows.filter(r=>r.broken);
    const early=kill.filter(r=>r.t<=5);
    console.log('四级火力一阶追踪矢', '5 秒内击破',early.length,'/',rows.length,'计时内击破',kill.length);
    if (output.retries.length) console.log('横移后击破',output.retries.filter(r=>r.broken).length,'/',output.retries.length);
    if (!args.includes('--measure')) {
      assert.ok(early.length<=Math.floor(rows.length*.08),'第一幕拾取三次就能站定速破 '+JSON.stringify(early));
      if (sweep) {
        const stalled=output.retries.filter(r=>!r.broken);
        assert.ok(kill.length>=rows.length*.55 && stalled.length<=rows.length*.1,
          '起步装备跟着弱点也经常打不穿 '+JSON.stringify(stalled));
      }
    }
  }
  if (!args.includes('--measure')) {
    for (const color of ['red','blue','purple']) {
      for (const distance of [300,650]) {
        const row = guns.filter(g=>g.color===color && g.distance===distance);
        const [start,mid,full,first,,arrows,advanced] = row.map(g=>g.main);
        assert.ok(row.every(g=>g.main>0 && g.main<=(escorts ? 110 : 92)), '单体输出异常 '+JSON.stringify(row));
        assert.ok(start<mid && mid<full && full<first && first<arrows && full<start*2.2,
          '升级应有收益，数次拾取不能使单体输出飞涨 '+JSON.stringify(row));
        assert.ok(arrows-full<=18 && advanced>=arrows, '追踪矢不应主宰单体输出 '+JSON.stringify(row));
      }
      const [noWing,,all] = wings.filter(g=>g.color===color);
      assert.ok(all.targets===5 && all.total-noWing.total>=35, '多矢应能覆盖五列 '+color);
    }
    // 纯站桩要能看到首轮出招。需要移动/破阵的机关允许到时仍未打穿。
    assert.ok(instant.length <= Math.ceil(bosses.length*(escorts ? .18 : .08)), '站桩速破过多 '+JSON.stringify(instant));
    assert.ok(clear.length>=bosses.length*.7 && median>=5 && median<15,
      '站桩的击破率或时长异常 '+JSON.stringify(bosses.filter(b=>!b.broken)));
  }
} finally {
  await browser.close();
}
