// 首领拍片：用演武入口直达某个首领的某一段，按固定时钟推进，截成拼图，并报出弹量、挨打次数和用时。
// 用法：node tools/film.mjs KUN:1,KUN:2,PENG:1 输出目录 [--at=2,4,6 | --from=2 --every=1.5 --n=12] [--cols=4] [--cell=360]
//       [--bot=dodge|none] [--god=0] [--power=5] [--weapon=red] [--jobs=3] [--url=http://127.0.0.1:5190/] [--js=文件]
// 逗号分开的多段在同一个浏览器里并行拍，每段一张图。--js 导出 default 函数 (game, world, film, key)，每帧推进前执行，用来演示操作。
// --heard=目录 另存这段时间里游戏发出的全部声音事件，交给 tools/render-mix.mjs 渲染成能听的整场混音。
// --video=秒数 从 --from 起录一段 30 帧的无声画面（目录/首领-段.mp4），配 --heard 时声音事件也从这一刻算起，拿去给画面配声音。
// --play 不截图，从该段一路打到首领结束，只报每段的数值。段数不齐、收不了场、飞机推不动或页面报错时返回非零。
// WSL 里的浏览器只有软件渲染，默认改用 Windows 端的无头 Chrome 走真显卡。FILM_LOCAL=1 用本机浏览器。
// 几个工作区同时拍时各设一个 FILM_SLOT=1..9，避免抢同一个浏览器目录。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';
import { captureFlags, findChrome } from './lab/environment.mjs';

const CHAPTER = {RAID:1,SERPENT:1,SPARROW:1,PAGODA:2,MIRAGE:2,LEIGONG:3,KUN:3,PENG:3};
const args = process.argv.slice(2), opt = {};
const [list, dir = '.shots/film'] = args.filter(a => !a.startsWith('--'));
for (const a of args) if (a.startsWith('--')) { const [k,v = '1'] = a.slice(2).split('='); opt[k] = v; }
const jobs = (list ?? '').split(',').map(s => { const [boss,phase = '1'] = s.split(':'); return {boss,phase}; });
if (jobs.some(j => !CHAPTER[j.boss])) throw Error('首领只有 ' + Object.keys(CHAPTER).join(' '));
const at = opt.at ? opt.at.split(',').map(Number)
  : Array.from({length:Number(opt.n ?? 12)}, (_,i) => Number(opt.from ?? 2) + i*Number(opt.every ?? 1.5));
const WIN = '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe';
const common = ['--ignore-gpu-blocklist','--no-first-run','--autoplay-policy=no-user-gesture-required','--mute-audio'];

async function open() {
  if (process.env.FILM_LOCAL || !existsSync(WIN)) return puppeteer.launch({executablePath:findChrome(), headless:true, pipe:true,
    protocolTimeout:600000, args:[...captureFlags(), ...common]});
  const port = process.env.FILM_SLOT ? 9900 + Number(process.env.FILM_SLOT) : 9400 + process.pid%400;
  spawn(WIN, ['--headless=new','--remote-debugging-port='+port,'--user-data-dir=C:\\Windows\\Temp\\inksky-film-'+(process.env.FILM_SLOT ? 's'+process.env.FILM_SLOT : port%8), ...common,'about:blank'],
    {stdio:'ignore'}).unref();
  for (let i=0; i<40; i++) {
    await new Promise(r => setTimeout(r,250));
    try { return await puppeteer.connect({browserURL:'http://127.0.0.1:'+port, protocolTimeout:600000}); } catch { /* 还没起来 */ }
  }
  throw Error('Windows 端 Chrome 没有启动');
}

async function hear(page, tag) {
  if (!opt.heard) return;
  mkdirSync(opt.heard, {recursive:true});
  writeFileSync(join(opt.heard, tag+'.json'), JSON.stringify(await page.evaluate(() => window.__film.heard())));
}

async function shoot(browser, {boss,phase}) {
  const page = await browser.newPage(), errors = [], tag = boss+'-'+phase, log = [], t0 = Date.now();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type()==='error' || /warn/.test(m.type()) && /缺少|INVALID|图片加载失败/.test(m.text())) errors.push(m.text()); });
  await page.setViewport(opt.narrow ? {width:1200, height:1000} : {width:1920, height:1080}); // 宽屏台词在侧栏，--narrow=1 看叠在战场里的窄屏布局
  await page.evaluateOnNewDocument(() => {
    let seed = 1745;
    Math.random = () => ((seed = (1664525*seed + 1013904223) >>> 0) / 4294967296);
    window.savedRAF = requestAnimationFrame.bind(window);
    // 停掉自动重绘后，截图可能晚于浏览器清空画布，拍出整张黑格；拍片时让画布保留上一帧。
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, o) { return getContext.call(this, kind, kind === 'webgl2' ? {...o, preserveDrawingBuffer: true} : o); };
    window.requestAnimationFrame = fn => window.__game && window.__ready ? 0 : window.savedRAF(fn);
  });
  await page.goto(opt.url ?? 'http://127.0.0.1:5190/', {timeout:60000});
  await page.waitForFunction(() => window.__game?.state === 'title' && window.__game.r.ready, {polling:100, timeout:60000});
  log.push(tag+' 载入 '+(Date.now()-t0)+'ms');
  await page.evaluate(() => { window.__ready = true; });
  await page.evaluate(setup, {boss, chapter:CHAPTER[boss], phase:Number(phase), bot:opt.bot ?? 'dodge', god:(opt.god ?? (opt.play ? '0' : '1'))==='1',
    power:Number(opt.power ?? 5), weapon:opt.weapon ?? 'red', missile:Number(opt.missile ?? 2), diff:opt.diff ?? 'normal'});
  if (opt.js) await page.evaluate(`window.__film.act = (${readFileSync(opt.js,'utf8').replace(/^export default\s*/m,'').replace(/;\s*$/,'')})`);
  if (opt.play) {
    const {rows, faults} = await page.evaluate(() => window.__film.play());
    for (const r of rows) log.push(tag+' '+JSON.stringify(r));
    errors.push(...faults);
    await hear(page, tag);
  }
  else if (opt.video) {
    mkdirSync(dir, {recursive:true});
    const file = join(dir, tag+'.mp4'), r = await page.evaluate(from => window.__film.begin(from), Number(opt.from ?? 0));
    const ff = spawn('ffmpeg', ['-v','error','-y','-f','image2pipe','-c:v','mjpeg','-r','30','-i','-','-vf','scale=720:960','-c:v','libx264','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',file], {stdio:['pipe','inherit','inherit']});
    for (let i=0; i<Number(opt.video)*30; i++) {
      await page.evaluate(() => window.__film.frame());
      if (!ff.stdin.write(Buffer.from(await page.screenshot({type:'jpeg', quality:90, optimizeForSpeed:true, clip:{x:r.x, y:r.y, width:r.w, height:r.h}})))) await once(ff.stdin,'drain');
    }
    ff.stdin.end(); await once(ff,'close');
    log.push('saved '+file);
    await hear(page, tag);
  }
  else {
    const shots = [];
    for (const [i,t] of at.entries()) {
      const s = await page.evaluate(t => window.__film.to(t), t);
      shots.push(Buffer.from(await page.screenshot({clip:{x:s.r.x, y:s.r.y, width:s.r.w, height:s.r.h}})));
      log.push(`${tag} #${i} t=${t} 段${s.phase} 血${s.hp}% 弹${s.bullets} 挨打${s.hits} ${s.action ?? ''}`);
      if (s.over) break;
    }
    const w = Number(opt.cell ?? 360), h = Math.round(w*4/3), cols = Math.min(Number(opt.cols ?? 4), shots.length), file = join(dir, tag+'.png');
    const tiles = await Promise.all(shots.map(async (b,i) => ({input:await sharp(b).resize(w,h,{fit:'fill'}).toBuffer(), left:i%cols*w, top:Math.floor(i/cols)*h})));
    mkdirSync(dir, {recursive:true});
    await sharp({create:{width:cols*w, height:Math.ceil(shots.length/cols)*h, channels:3, background:'#000'}}).composite(tiles).png().toFile(file);
    log.push('saved '+file);
    await hear(page, tag);
  }
  if (errors.length) { log.push(tag+' 出错 '+[...new Set(errors)].slice(0,6).join(' | ')); process.exitCode = 1; }
  log.push(tag+' 共 '+(Date.now()-t0)+'ms');
  console.log(log.join('\n'));
  await page.close();
}

const browser = await open();
try {
  const queue = [...jobs];
  await Promise.all(Array.from({length:Math.min(Number(opt.jobs ?? 3), jobs.length)}, async () => {
    for (let j; (j = queue.shift());) await shoot(browser, j).catch(e => { console.log(j.boss, j.phase, '失败', e.message); process.exitCode = 1; });
  }));
} finally { await browser.close(); }

function setup(o) {
  window.requestAnimationFrame = window.savedRAF;
  const g = window.__game, w = g.world, p = w.player, held = new Set();
  g.r.setQuality?.('high'); g.r.setRenderScale?.(1);
  w.setDifficulty(o.diff);
  g.onDifficultyChange?.(o.diff);
  g.onTestStart({chapter:o.chapter, checkpoint:o.boss, bossPhase:o.phase, god:o.god, fullInk:false, fullBombs:false,
    weapon:o.weapon, power:o.power, missile:o.missile, brushPower:2, bombLevel:2, companions:[], passives:[]});
  w.rng.s = 1745;
  const key = (code, down) => {
    if (held.has(code)===down) return;
    down ? held.add(code) : held.delete(code);
    window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup', {code, key:code, bubbles:true}));
  };
  let hits = 0, alive = true, frames = 0;
  // 简单走位：远离近处的弹，同时往首领正下方靠，用来看画面和粗量难度，不代表真人水平。
  function dodge() {
    let fx = 0, fy = 0;
    const b = w.bossE;
    fx += ((b?.x ?? 450) - p.x)*.004; fy += (930 - p.y)*.006;
    for (const s of w.bullets.list) if (!s.dead) {
      const nx = s.x + (s.vx ?? 0)*.22, ny = s.y + (s.vy ?? 0)*.22, dx = p.x-nx, dy = p.y-ny, d = Math.hypot(dx,dy);
      if (d<130) { fx += dx/d*(130-d)*.035; fy += dy/d*(130-d)*.03; }
    }
    if (p.x<90) fx += 1.2; if (p.x>810) fx -= 1.2; if (p.y>1130) fy -= 1; if (p.y<560) fy += 1;
    key('KeyD',fx>.35); key('KeyA',fx<-.35); key('KeyS',fy>.35); key('KeyW',fy<-.35);
  }
  // 声音按画面时间记，顿帧和慢动作也算在内。
  const sounds = [], stamp = () => frames/60;
  for (const [name,id] of [['sfx'],['music','@music']]) {
    const real = w.audio[name].bind(w.audio);
    w.audio[name] = (...a) => { sounds.push(id ? {t:stamp(), id, args:a} : {t:stamp(), id:a[0], opts:a[1]}); return real(...a); };
  }
  let from = 0;
  const f = window.__film = {act:null, heard:() => {
    const score = sounds.filter(e => e.id==='@music' && e.t<=from).at(-1);
    return {duration:stamp()-from+1, events:[...score ? [{...score, t:0}] : [], ...sounds.filter(e => e.t>from).map(e => ({...e, t:e.t-from}))]};
  }, step() {
    key('KeyZ',true);
    if (g.state==='continue') { key('Enter',frames%20<3); }
    else if (o.bot==='dodge') dodge();
    f.act?.(g,w,f,key);
    g.input.poll(); g.update(1/60); frames++;
    if (alive && !p.alive) hits++;
    if (p.lives<3) p.lives = 3; // 量数值要打完全程，挨打次数另外记
    alive = p.alive;
  }, start:undefined,
  ready() { for (let i=0; i<1800 && !w.bossE && !w.bridge; i++) f.step(); f.start = w.t; from = frames/60; },
  async to(t) {
    if (f.start===undefined) f.ready();
    let n = 0;
    while (w.t-f.start < t && g.state!=='title' && w.bossE) { f.step(); if (++n%2===0 || t-(w.t-f.start)<.3) g.render(); if (n%20===0) await new Promise(r=>setTimeout(r,0)); }
    g.render();
    document.getAnimations().forEach(a=>{ try { a.finish(); } catch {} });
    const b = w.bossE, r = g.r.playCss;
    return {r, over:!b, phase:b?.data.phase, hp:b ? Math.round(b.hp/b.maxHp*100) : 0, bullets:w.bulletCount(), hits, action:b?.data.action ?? b?.data.bodyPhase};
  },
  async begin(t) {
    f.ready();
    for (let n=0; w.t-f.start < t && n<60*600; n++) { f.step(); if (n%6===0) { g.render(); await new Promise(r=>setTimeout(r,0)); } }
    from = frames/60;
    return g.r.playCss;
  },
  frame() { f.step(); f.step(); g.render(); },
  async play() {
    f.ready();
    const rows = [], faults = [], fights = [];
    let row, last, foe, clock = w.t, stopped = 0, pinned = 0, at = [p.x,p.y];
    while (w.bossE && frames<60*600) {
      f.step();
      // 隔三秒画一帧，绘制里的报错和缺图也要露出来。
      if (frames%180===0) { g.render(); await new Promise(r=>setTimeout(r,0)); }
      if (w.t===clock) { if (++stopped>900) { faults.push('停在 '+g.state); break; } continue; }
      clock = w.t; stopped = 0;
      // 按着方向键却五秒没挪动，算飞机卡死。顶在场边不算。
      const pushed = held.has('KeyA') && p.x>30 || held.has('KeyD') && p.x<870;
      if (p.alive && pushed && p.x===at[0] && p.y===at[1]) { if (++pinned===300) faults.push('飞机推不动 '+[Math.round(p.x),Math.round(p.y),w.t.toFixed(1)]); }
      else pinned = 0;
      at = [p.x,p.y];
      const b = w.bossE, ph = w.fightingBoss ? b?.data.phase : undefined;
      // 鲲打完直接化鹏，一局里可以连着两场。
      if (b && b!==foe) { fights.push({name:b.def.boss?.name, want:b.def.boss?.phases ?? 0, from:foe ? 1 : o.phase, seen:[]}); foe = b; last = undefined; }
      if (b && ph!==undefined && (ph!==last || !row)) { row = {首领:b.def.sprite, 段:ph, 秒:0, 弹均:0, 弹峰:0, 挨打:0, n:0, h0:hits}; rows.push(row); fights.at(-1).seen.push(ph); }
      last = ph;
      if (row && ph!==undefined) { const c = w.bulletCount(); row.n++; row.弹均 += c; row.弹峰 = Math.max(row.弹峰,c); row.挨打 = hits-row.h0; }
    }
    if (w.bossE && !faults.length) faults.push('十分钟没有收场');
    if (!fights.length) faults.push('首领没有出场');
    for (const {name,want,from,seen} of fights) {
      const full = Array.from({length:want-from+1},(_,i)=>from+i).join();
      if (!want || seen.join()!==full) faults.push(name+' 段数不齐，打到 '+seen+'，应为 '+full);
    }
    return {faults, rows:rows.map(({n,h0,...r}) => ({...r, 秒:Math.round(n/6)/10, 弹均:Math.round(r.弹均/n)}))};
  }};
}
