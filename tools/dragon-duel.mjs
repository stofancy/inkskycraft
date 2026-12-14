// 同一条追击路线用于实战测量与连续摄录。传入浏览器后只依赖参数、游戏实例和录制时钟。
export const red = {weapon:'red', power:5, missile:2, passives:['R1','R4','W1']};

export function duel({film=false, id, cast, slash, difficulty='normal', height=850, god=false, pursue=false,
  scenario=1745, tactics, ...kit}) {
  const g = window.__game, w = g.world, p = w.player, r = window.recorder;
  const round = n => Math.round(n*100)/100;
  // 从上局演武回到标题也会初始化掉落。必须在这一步之后再设种子。
  g.toTitle();
  w.setDifficulty(difficulty);
  let seed = scenario;
  Math.random = () => ((seed = (1664525*seed + 1013904223) >>> 0) / 4294967296);
  const options = {chapter:1, checkpoint:'SERPENT', bossPhase:1, god, fullInk:false, fullBombs:false,
    companions:['chiyan','moyuan'], brushPower:1, bombLevel:1, ...kit};
  if (film) r.preroll(()=>g.onTestStart(options),0);
  else g.onTestStart(options);
  w.rng.s = scenario;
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
  let waiting = 0, result, exit;
  const mark = (...args) => { if (film) r.marks.push([r.time(),...args]); };
  function step() {
    if (frames>=60*360) throw Error(id+' 六分钟未结束 '+JSON.stringify(bars));
    if (result) {
      // 保留完整焚身和收势，不把它算进第四条血。
      if (w.bossE!==exit) return true;
      r.tick();
      return false;
    }
    if (g.state === 'continue') {
      release();
      if (waiting++<18) { r.tick(); return false; }
      waiting = 0;
      key('Enter',true); r.tick(); key('Enter',false);
      if (g.state !== 'playing') throw Error(id+' 原地续战失败 '+g.state);
      continues++;
      if (bar) bar.continues++;
      return false;
    }
    if (g.state !== 'playing') throw Error(id+' 意外退出 '+g.state);
    const boss = w.bossE, d = boss?.data.paperBattle;
    // 在 World.tick 前读上一帧结果。连着换段的超时也能按 phase 分开，排除段间等待。
    if (bar && (!w.fightingBoss || boss?.data.phase !== bar.phase)) {
      bar.seconds = round(w.t-start);
      bar.inputSeconds = round((frames-first)/60);
      mark('收段',bar.phase,bar.inputSeconds);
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
      result = {id, ...(tactics && {scenario,tactics}), difficulty:w.diffId, height, god, pursue, dropSeed:log?.dropSeed, options,
        deaths, continues, rescues, casts, bars, release:w.chapterPath.cloudShip?.release,
        result:boss.data.bossResult, revision:log?.revision};
      if (!film) return true;
      mark('离场',result.result);
      exit = boss;
      r.tick();
      return false;
    }
    if (w.fightingBoss && d && !bar) {
      start = w.t; first = frames;
      attack = hook = stamp = undefined;
      bar = {phase:boss.data.phase, hp:boss.maxHp, limit:w.bossPhaseLimit, power:p.power, missile:p.missile,
        actions:[], deaths:0, continues:0, strokes:0, casts:0, rescues:0};
      bars.push(bar);
      mark('起段',bar.phase,bar.hp);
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
    if (tactics && tactics!=='aim') {
      for (const code of ['KeyE','Digit4','Digit5','Digit6']) key(code,false);
      // 每隔十二帧看一次招式状态。先接已擦过的弹，再合击、追破绽或向前破阵。
      if (bar && !rescue && !pen && !p.bombT && frames%12===0) {
        const {moves}=w.moves.hud, guard=w.moves.guardOpportunity;
        const ready=id=>moves.some(m=>m.id===id && m.available && m.cooldown<1e-6 && p.ink>=m.cost);
        if (guard==='refund') key('KeyE',true);
        else if (bar.phase!==3) {
          if (tactics==='team' && ready('assist')) key('Digit6',true);
          else if (tactics==='team' && ready('dash') && p.y>480 && d.exposed) key('Digit5',true);
          else if (ready('cut')) key('Digit4',true);
          else if (guard) key('KeyE',true);
        }
      }
    }
    const opening = cast && bar && bar.phase!==3 && (pursue || (!bar.casts && !bar.rescues)) && !rescue && !p.bombT;
    key('KeyX',p.bombs>0 && (rescue || !!opening) && !held.has('KeyX'));
    // 每六帧重估龙首或名签位置。第三段包括超时后补划，旧版同样按两行分别落笔。
    if (frames%6===0 && boss) {
      const tag = w.enemies.find(e=>e.def.sprite==='pd-register' && !e.dead && e.alpha>0 && !e.data.decorative);
      let aim = tag ?? boss;
      if (pursue && d && bar && !tag && !(w.targetable(boss) && (boss.frame===2 || d.exposed))) {
        const claw = d.harbor.chain?.claw;
        aim = claw && w.targetable(claw) ? claw : w.enemies.find(e =>
          !e.dead && w.targetable(e) && e.data.paperOpen && e.data.lampLeft>0 && (e.data.hot || !e.data.heat)
          && e.x>60 && e.x<840 && e.y>140 && e.y<height-24) ?? boss;
      }
      const {x,y} = aim;
      key('ArrowLeft',p.x>x+18); key('ArrowRight',p.x<x-18);
      key('ArrowUp',p.y>height+20); key('ArrowDown',p.y<height-20);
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
    const used = w.moves.total;
    r.tick(); frames++;
    if (tactics && bar && w.moves.total>used) (bar.used??=[]).push(w.moves.lastId);
    if (alive && !p.alive) { mark('掉命'); deaths++; if (bar) bar.deaths++; }
    if (bombT<=0 && p.bombT>0) {
      mark(rescue ? '决死' : '泼墨',p.weapon);
      if (rescue) { rescues++; if (bar) bar.rescues++; }
      else { casts++; if (bar) bar.casts++; }
    }
    return false;
  }
  if (!film) {
    while (!step()) { /* 只推进模拟，省掉绘制与声音 */ }
    return result;
  }
  r.advance = stride => {
    for (let i=0;i<stride;i++) if (step()) return true;
    return false;
  };
  r.stats = () => ({duel:result});
}
