// node tools/validate-dragon-duel.mjs [URL 或离线 HTML] [--measure] [--out=duel.json]
// 普通演武从第一段打到离场判定。真图集、键盘和跨帧画笔，跳过绘制与声音。
// 两只演武伙伴，固定跟靶，不估计通关率。每组只在入场装配，掉命和原地续战照常扣火力。
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {prepareRecording, recordingBrowser} from './record-game.mjs';

const args = process.argv.slice(2);
const target = args.find(a => !a.startsWith('--')) ?? 'http://127.0.0.1:5173/';
const url = /^(https?|file):/.test(target) ? target : pathToFileURL(target).href;
const red = {weapon:'red', power:5, missile:2, passives:['R1','R4','W1']};
const kits = [
  {...red, id:'red'},
  {...red, id:'slash', missile:3, passives:['W1','W4','R1'], slash:true},
  {...red, id:'cast', cast:true},
  {...red, id:'blue', weapon:'blue', passives:['B1','B4','W1']},
  {...red, id:'purple', weapon:'purple', passives:['T1','T4','W1']},
  {...red, id:'max', power:8, missile:4, brushPower:5, bombLevel:5, cast:true, slash:true,
    passives:['R1','R4','W1','W4','Q1','Q4','I2','I4']},
];

function duel({id, cast, slash, ...kit}) {
  const g = window.__game, w = g.world, p = w.player, r = window.recorder;
  const round = n => Math.round(n*100)/100;
  let seed = 1745;
  Math.random = () => ((seed = (1664525*seed + 1013904223) >>> 0) / 4294967296);
  g.toTitle();
  w.setDifficulty('normal');
  const options = {chapter:1, checkpoint:'SERPENT', bossPhase:1, god:false, fullInk:false, fullBombs:false,
    companions:['chiyan','moyuan'], brushPower:1, bombLevel:1, ...kit};
  g.onTestStart(options);
  w.rng.s = 1745;
  const bars = [], held = new Set();
  function key(code, down) {
    if (held.has(code) === down) return;
    r.key(code, down);
    if (down) held.add(code); else held.delete(code);
  }
  function release() { for (const code of held) key(code,false); }

  let frames = 0, deaths = 0, continues = 0, rescues = 0, casts = 0;
  let bar, start, first, pen, ready = 0, attack, hook, stamp;
  // 官印本身不占主血条。单独采样，观察中线瞄着名签时哪些自动火力顺便夺了印。
  const damage=w.damage;
  w.damage=function(e,...args) {
    if (e.def.sprite!=='pd-stamp' || !bar) return damage.call(this,e,...args);
    const before=Math.max(e.hp,0), kind=args[5] ?? args[4] ?? 'neutral';
    damage.call(this,e,...args);
    const paid=before-Math.max(0,e.hp);
    if (paid<=0) return;
    const stamps=bar.stamps ??= [];
    let s=stamps.at(-1);
    if (s?.id!==e.id) {
      s={id:e.id,side:e.data.side,from:round(w.t-start),hp:e.maxHp,onAxis:0,offAxis:0,damage:{}};
      stamps.push(s);
    }
    s.damage[kind]=(s.damage[kind] ?? 0)+paid;
    s[e.data.front ? 'onAxis' : 'offAxis']+=paid;
    s.left=round(Math.max(0,e.hp));
    s.to=round(w.t-start);
    if (!s.left) s.last=kind;
  };
  while (frames < 60*360) {
    if (g.state === 'continue') {
      release();
      for (let n=0; n<18; n++) r.tick();
      key('Enter',true); r.tick(); key('Enter',false);
      if (g.state !== 'playing') throw Error(id+' 原地续战失败 '+g.state);
      continues++;
      if (bar) bar.continues++;
    }
    if (g.state !== 'playing') throw Error(id+' 意外退出 '+g.state);
    const boss = w.bossE, d = boss?.data.paperBattle;
    // 在 World.tick 前读上一帧结果。连着换段的超时也能按 phase 分开，排除段间等待。
    if (bar && (!w.fightingBoss || boss?.data.phase !== bar.phase)) {
      bar.seconds = round(w.t-start);
      bar.inputSeconds = round((frames-first)/60);
      bar = undefined;
    }
    if (boss?.data.bossResult) {
      release();
      const log = w.journal?.run ?? JSON.parse(localStorage.getItem('inksky.combat.v1') || '[]')[0];
      for (const b of bars) {
        b.broken = boss.data.phaseResults.find(v=>v.phase===b.phase)?.broken;
        b.journal = log?.bars.find(v=>v.phase===b.phase);
      }
      w.damage=damage;
      return {id, options, deaths, continues, rescues, casts, bars, release:w.chapterPath.cloudShip?.release,
        result:boss.data.bossResult, revision:log?.revision};
    }
    if (w.fightingBoss && d && !bar) {
      start = w.t; first = frames;
      attack = hook = stamp = undefined;
      bar = {phase:boss.data.phase, hp:boss.maxHp, limit:w.bossPhaseLimit, power:p.power, missile:p.missile,
        actions:[], deaths:0, continues:0, strokes:0, casts:0, rescues:0};
      bars.push(bar);
    }
    if (bar) {
      // 只数进入攻击判定的招、真正挂住的链和已掷出的印。预警期间断招不重复计算。
      const note = move => bar.actions.push({at:round(w.t-start), move});
      const chain = d.harbor.chain, seal = d.register?.stamp;
      if (bar.phase!==3 && d.active && d.move!=='tether' && attack!==d.round) {
        attack = d.round; note(d.move);
      }
      if (chain?.hooked && hook!==chain) { hook = chain; note('hook'); }
      if (seal && stamp!==seal) { stamp = seal; note('stamp'); }
    }
    key('KeyZ',true); key('ShiftLeft',true);
    const rescue = p.deathbombT>0;
    const opening = cast && bar && bar.phase!==3 && !bar.casts && !bar.rescues && !rescue && !p.bombT;
    key('KeyX',p.bombs>0 && (rescue || !!opening) && !held.has('KeyX'));
    // 每六帧重估龙首或名签位置。第三段包括超时后补划，旧版同样按两行分别落笔。
    if (frames%6===0 && boss) {
      const tag = w.enemies.find(e=>e.def.sprite==='pd-register' && !e.dead && e.alpha>0 && !e.data.decorative);
      const {x,y} = tag ?? boss;
      key('ArrowLeft',p.x>x+18); key('ArrowRight',p.x<x-18);
      key('ArrowUp',p.y>870); key('ArrowDown',p.y<830);
      if (!pen && !rescue && !opening && frames>=ready && (tag || (slash && bar && p.ink>.24))
          && x>0 && x<900 && y>0 && y<1200) {
        const a = Math.max(0,x-105), z = Math.min(900,x+105);
        if (w.brush.pointerDown(1,a,y)) {
          pen = {a,z,y,i:0}; ready = frames+38;
          if (bar) bar.strokes++;
        }
      }
    }
    if (pen && w.brush.active) w.brush.pointerMove(1,pen.a+(pen.z-pen.a)*++pen.i/18,pen.y,pen.i===18);
    if (!w.brush.active) pen = undefined;
    const {alive,bombT} = p;
    r.tick(); frames++;
    if (alive && !p.alive) { deaths++; if (bar) bar.deaths++; }
    if (bombT<=0 && p.bombT>0) {
      if (rescue) { rescues++; if (bar) bar.rescues++; }
      else { casts++; if (bar) bar.casts++; }
    }
  }
  throw Error(id+' 六分钟未结束 '+JSON.stringify(bars));
}

const browser = await recordingBrowser();
try {
  const page = await browser.newPage();
  const errors = await prepareRecording(page,url,{width:960,height:720},{seed:1745,dry:true});
  const rows = [];
  for (const kit of kits) {
    const row = await page.evaluate(duel,kit);
    rows.push(row);
    console.log(row.id, '战斗秒/输入秒/出招数', row.bars.map(b=>
      [b.seconds,b.inputSeconds,b.actions.length].join('/')+(b.broken?' 击破':' 超时')).join('，'),
      '掉命/续关',row.deaths+'/'+row.continues,'主动/决死',row.casts+'/'+row.rescues);
  }
  const file = args.find(a=>a.startsWith('--out='))?.slice(6);
  if (file) await writeFile(file,JSON.stringify(rows,null,2)+'\n');
  assert.deepEqual(errors,[]);
  for (const row of rows) {
    assert.deepEqual(row.bars.map(b=>b.phase),[1,2,3,4],row.id);
    for (const b of row.bars) {
      const msg = row.id+' 第'+b.phase+'段';
      assert.ok(b.seconds>0 && b.inputSeconds>0 && typeof b.broken==='boolean',msg);
      const j = b.journal;
      if (args.includes('--measure') && !j) continue;
      assert.ok(j && j.hp===b.hp && Math.abs(j.seconds-b.seconds)<.05 &&
        Math.abs(j.inputSeconds-b.inputSeconds)<.05, msg+' 战报计时或血量不符');
      assert.equal(j.result,b.broken ? b.phase===3 ? 'cut' : 'broken' : 'survived',msg);
    }
  }
  if (!args.includes('--measure')) {
    for (const row of rows) {
      for (const b of row.bars) {
        const damage = Object.values(b.journal.damage).reduce((sum,n)=>sum+n,0);
        assert.ok(Math.abs(b.journal.hp-b.journal.remaining-damage)<.1, row.id+' 扣血与来源之和不符 '+JSON.stringify(b.journal));
        if (b.phase===3) {
          // 六组只朝名签横划。精准双截、对准射印的捷径在 validate-paper 中另测。
          assert.ok(b.inputSeconds>10 && b.actions.filter(a=>a.move==='stamp').length>=2, row.id+' 跳过了查封令');
          const first=b.stamps?.[0];
          const labels = b.journal.events.map(e=>e.label);
          const chase = labels.indexOf('官印追朱雀'), ship = labels.indexOf('官印压云梭');
          assert.ok(chase>=0 && ship>chase,row.id+' 缺少追人再压船');
          const firstStamp = labels.slice(chase,ship);
          assert.ok(first?.side && first.left>0 && !first.onAxis &&
            !firstStamp.some(label=>label==='圈夺官印' || label==='击碎官印'),
            row.id+' 未主动瞄印却自动截下了侧印 '+JSON.stringify(first));
          // 决死泼墨可能先烧掉追击目标。撤印与落印均须有明确的事件顺序。
          const withdrawn = firstStamp.indexOf('除名撤印');
          const burned = firstStamp.indexOf('朱雀除名');
          assert.ok(firstStamp.includes('官印落地') || (burned>0 && withdrawn>burned &&
            firstStamp.slice(0,burned).some(label=>label.includes('决死泼墨'))),
            row.id+' 首印既未落地，也没有先泼墨解除对应名签 '+JSON.stringify(firstStamp));
        } else {
          assert.ok(b.inputSeconds>11 && b.actions.length>=2, row.id+' 缺少交锋 '+JSON.stringify(b));
        }
      }
    }
    assert.ok(rows.filter(r=>r.bars[2].journal.events.some(e=>e.label==='官印落地')).length>=5,
      '不瞄侧印时，至少五套配装应承受第一次砸印');
    assert.ok(rows.some(r=>r.casts>0) && rows.some(r=>r.rescues>0),'缺少主动或决死泼墨');
    assert.ok(rows.find(r=>r.id==='slash').bars[0].strokes>1,'未连续落笔');
    for (const n of [1,2,4]) {
      const seen = rows.filter(r=>r.bars[n-1].inputSeconds>15 && r.bars[n-1].actions.length>=2);
      assert.ok(seen.length>=rows.length*2/3,'第'+n+'段多数配装应有十五秒以上及两次出招机会，达标 '+seen.length+'/'+rows.length);
    }
  }
} finally { await browser.close(); }
