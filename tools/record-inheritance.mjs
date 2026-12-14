// node tools/record-inheritance.mjs 输出目录 [预览 URL] [--dry | --keyframes] [--compact]
// 前两镜是同一局普通演武，保留纸龙传招后的实际状态。末三镜用各幕演武直达末段。
import assert from 'node:assert/strict';
import {record} from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, p = w.player, rec = window.recorder;
  const {tick,key,marks,time,preroll} = rec;
  const traces = [], starts = [];
  let part = 0, f = 0, limit, received, shield, finish, opening, state, moves;
  let seed = 947;
  Math.random = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
  let steering, casting = false;
  function finishDragon() {
    const h=w.bossE, b=h?.data.paperBattle;
    const live=b?.enabled && b.phase===4;
    const target = live && b.bodies.find(v=>v.data.hot && w.targetable(v) && v.x>100 && v.x<800);
    let x = target ? target.x : h?.x;
    if (live && (b.move==='bite'||b.move==='cloud') && (b.warning||b.active)) x=b.target.x<450?700:200;
    if (!live || !p.alive) x=p.x;
    const direction = Math.abs(p.x-x)<35 ? null : x>p.x?'ArrowRight':'ArrowLeft';
    if (direction!==steering) {
      if (steering) key(steering,false);
      if (direction) key(direction,true);
      steering=direction;
    }
    const cast = !!(live && p.bombs && !w.mantra.cast && (p.deathbombT>0 ||
      p.bombs>1 && b.active && (b.move==='wall' || b.move==='fire')));
    if (cast!==casting) key('KeyX',casting=cast);
    return live && h.hpFrac<.17;
  }
  function start(chapter, checkpoint, bossPhase, god=false) {
    g.toTitle();
    g.onTestStart({chapter,checkpoint,bossPhase,brushPower:1,bombLevel:3,
      ...(checkpoint==='SERPENT' ? {weapon:'purple',power:6,missile:2} : {}),
      companions:[],passives:[],god,fullInk:false,fullBombs:false});
    p.autoFire = true;
  }
  function begin() {
    starts.push(time());
    if (!part) {
      // 先用实际装备与按键打到收尾，再开始取景。纸龙血量和阶段时钟照常推进。
      preroll(() => start(1,'SERPENT',4),3300,()=>{
        if (w.bossE?.data.paperBattle?.burning>=0) return true;
        return finishDragon();
      });
      marks.push([time(),'失控',p.lives,Math.round(w.bossE?.hp)]);
      limit=1500;
    } else if (part===1) {
      preroll(() => { p.autoFire=false; },1300,()=>w.paperDecoy.state==='ready' && w.bossE.age>1.4);
      marks.push([time(),'铜雀',w.paperDecoy.state,w.bossE?.age]);
      if (w.paperDecoy.state!=='ready') throw Error('上一战传招没有带入铜雀');
      moves = w.moves.total;
      limit = 1260;
    } else {
      const [id,phase] = [['SPARROW',6],['MIRAGE',6],['PENG',3]][part-2];
      preroll(() => start(part-1,id,phase,true),3000,()=>{
        if (id==='SPARROW' && w.bossE?.data.phaseCursor===6 && w.bossPhaseT<.06) {
          key('Digit3',w.bossPhaseT<.016);
          key('KeyX',w.bossPhaseT<.016);
        }
        return w.trial?.kind==='boss' && w.trial.elapsed>.16;
      });
      state = w.trial;
      if (!state) throw Error('未进入最后一笔 ' + id + ' ' + g.state);
      if (w.bossE.data.exhausted) throw Error('末段没有击破返光');
      marks.push([time(),state.title]);
      limit=part===4 ? 243 : 186;
    }
  }
  rec.advance = stride => {
    for (let i=0;i<stride;i++) {
      if (!f) begin();
      if (!part && !finish) {
        finishDragon();
        if (w.bossE?.data.paperBattle?.burning>=0) {
          finish = w.bossE.data.bossResult;
          marks.push([time(),'焚解',finish,p.lives]);
          w.checkpointTarget = 'SPARROW';
          Object.assign(w.testOptions,{checkpoint:'SPARROW',bossPhase:2});
        }
      }
      if (part===0 && w.inheriting && !received) {
        received = f;
        limit = f+150;
        marks.push([time(),'纸替身',p.lives]);
      } else if (part===1) {
        if (!shield && w.paperDecoy.freeMove) {
          shield = {f,lives:p.lives,bombs:p.bombs,ink:p.ink};
          marks.push([time(),'挡下',shield]);
          limit = f+103;
        }
        if (shield) {
          const age = f-shield.f;
          if (age===33 || age===47) key('ArrowLeft',age===33);
          if (age===35 || age===37) key('KeyQ',age===35);
          if (age===55) {
            opening = {f,lives:p.lives,bombs:p.bombs,ink:p.ink,move:w.moves.lastId,count:w.moves.total-moves};
            marks.push([time(),'追击',opening]);
          }
        }
      } else if (part>=2 && f>=37 && f<=84) {
        const u=(f-37)/47;
        const [x,y]=state.point(u);
        if (!u) {
          if (!w.brush.pointerDown(1,x,y)) throw Error('无法落笔 ' + part);
        } else w.brush.pointerMove(1,x,y+5*Math.sin(u*2*Math.PI),u===1);
        if (u===1) {
          traces.push([state.finale,state.contacts,state.encircled,state.resolved,state.stroke.length]);
          marks.push([time(),'落笔',...traces.at(-1)]);
        }
      }
      tick();
      f++;
      if (f>=limit) {
        if (part===0 && !received) throw Error('纸龙传招超时 '+[w.t,finish,w.bossE?.hp,p.lives,g.state]);
        if (part===1 && !shield) throw Error('未触发纸替身 '+[w.t,w.paperDecoy.state,p.lives,g.state]);
        f=0;
        if (++part===5) return true;
      }
    }
    return false;
  };
  rec.stats = () => ({finish,received,shield,opening,traces,starts});
},62);
assert.equal(result.finish,'broken');
assert.ok(result.received > 0);
assert.equal(result.opening.move,'dash');
assert.equal(result.opening.count,1);
for (const field of ['lives','bombs']) assert.equal(result.opening[field],result.shield[field]);
assert.ok(result.opening.ink >= result.shield.ink, '突进被扣墨');
assert.deepEqual(result.traces.map(t=>t.slice(0,2)),[['wings',7],['names',7],['sky',0]]);
assert.ok(result.traces.every(t=>t[3]===0 && t[4]>0));
