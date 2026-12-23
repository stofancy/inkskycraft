// node tools/record-cloud-escort.mjs 输出目录 [预览 URL] [--dry | --keyframes]
// 普通难度，同一局演武只剪掉中间波次。桥工、船甲、查封令、挡光全由实战生成。
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, rec = window.recorder, p = w.player;
  const { tick, key, marks, time } = rec;
  const dragon = () => w.bossE?.data.paperBattle;
  const boat = () => w.enemies.find(e => !e.dead && e.data.cloudEscort);
  const beams = [];
  let ledger, phase = 0, frame = 0, route, entered, watched, joined;
  let lift = 0, nextPen = 0, torn = 0;
  // 像玩家一样原地按笔夺两枚印。印先回船或回机，朱结解开再划名字。
  function freeShip() {
    if (frame===lift) {
      key('KeyC',false);
      key('ArrowRight',false);
    }
    if (frame<nextPen) return;
    if (ledger.canTrace && ledger.progress>.14 && ledger.counters<2) {
      key('KeyC',true);
      marks.push([time(),'圈印',ledger.counters+1]);
      lift=frame+61;
    } else if (ledger.counters===2 && !ledger.returning && ledger.left) {
      key('KeyC',true);
      key('ArrowRight',true);
      marks.push([time(),'划名',ledger.left]);
      lift=frame+21;
    } else return;
    nextPen=lift+9;
  }
  function skipTo(checkpoint, bossPhase) {
    w.checkpointTarget = checkpoint;
    Object.assign(w.testOptions, { checkpoint, bossPhase });
  }
  function until(end, message, limit = 1800) {
    while (!end() && limit-- > 0) tick();
    if (!end()) throw Error(message + ' ' + [g.state, w.currentCheckpoint, w.t.toFixed(2)]);
  }
  function stroke(k, frames, length, y) {
    if (k < 0 || k > frames) return;
    const x = 450 - length / 2 + length*k/frames;
    if (!k) {
      if (!w.brush.pointerDown(1,x,y)) throw Error('无法落笔 ' + time());
    } else w.brush.pointerMove(1,x,y-7*Math.sin(Math.PI*k/frames),k===frames);
  }
  function order() {
    g.toTitle();
    g.onTestStart({chapter:1,checkpoint:'RAID',bossPhase:1,brushPower:1,bombLevel:5,
      companions:[],passives:[],god:false,fullInk:false,fullBombs:false});
    p.autoFire = false;
    until(() => w.bridge && !p.entering,'护桥未开始');
    for (let k=0;k<60;k++) { stroke(k-25,34,430,760); tick(); }
    until(() => g.state==='growth','未进入护桥结算');
    marks.push([time(),'过桥',w.rescued]);
    skipTo('SERPENT',3);
    g.onChoice(w.progression.offers[0].id);
    until(() => dragon()?.releaseT>=.63,'纸龙没有入场');
  }
  function relay() {
    until(() => dragon()?.phase===4,'未进入失控');
    const dragonFight = dragon();
    p.autoFire = true;
    let steering, casting=false;
    function fly(x) {
      const direction=Math.abs(p.x-x)<4 ? null : x>p.x ? 'ArrowRight' : 'ArrowLeft';
      if (steering!==direction) {
        if (steering) key(steering,false);
        if (direction) key(direction,true);
        steering=direction;
      }
    }
    for (let i=0;i<3000 && dragonFight.burning<0 && dragon()===dragonFight && g.state==='playing';i++) {
      const b=dragonFight;
      let x=Math.max(160,Math.min(740,b.head.x));
      if ((b.move==='bite'||b.move==='cloud') && (b.warning||b.active)) x=b.target.x<450 ? 720 : 180;
      if (b.move==='tail' && (b.warning||b.active)) x=b.gap;
      fly(Math.abs(p.x-x)<30 ? p.x : x);
      const cast=!!(p.bombs && !w.mantra.cast && (p.deathbombT>0 ||
        p.bombs>1 && b.active && (b.move==='wall'||b.move==='fire')));
      if (cast!==casting) key('KeyX',casting=cast);
      tick();
    }
    fly(p.x);
    key('KeyX',false);
    p.autoFire = false;
    route = structuredClone(w.chapterPath.cloudShip);
    marks.push([time(),'离场',dragonFight.head.data.bossResult,route]);
    skipTo('SPARROW',2);
    // 从失控结束的位置飞回中桩下方，不能假定追打过亮鳞后还在中线。
    until(() => {
      fly(450);
      return w.bossE?.def.sprite==='b_sparrow_body' && w.bossE.age>=1.17;
    },'铜雀没有入场');
    fly(p.x);
  }
  rec.advance = stride => {
    for (let i=0;i<stride;i++) {
      if (frame===0 && phase===0) {
        // 预演入场时同步网页动画，标题退场和选牌面板不能盖住第一笔。
        rec.preroll(order,44);
        rec.preroll(() => until(() => dragon()?.phase===3,'没有查封令'),1);
        ledger = dragon().register;
      } else if (frame===0) rec.preroll(relay,36);
      if (phase===0) {
        freeShip();
        if (ledger.tearing && !torn) torn=frame;
        if (frame>910) throw Error('未能两次截印再划名 '+[ledger.counters,ledger.left,p.ink,g.state]);
      } else if (joined!==undefined) {
        const age = frame-joined;
        if (age===173 || age===207) key('ArrowRight',age===173);
        if (age===351 || age===376) key('ArrowLeft',age===351);
      }
      tick();
      if (phase && !entered && boat()) {
        joined = frame;
        entered = { armor:boat().data.cloudEscort.ship.armor, lives:p.lives, crew:boat().data.crew };
        marks.push([time(),'云梭回援',entered]);
      }
      const guard = boat()?.data.cloudEscort.guard;
      if (guard && guard!==watched && w.t-guard.at > guard.warn+.13) {
        const beam = w.lasers.find(l => !l.dead && l.o.follow===guard.pillar);
        if (!beam || beam.t < beam.o.warn) throw Error('没有对应的柱光');
        beams.push({x:beam.x, y:beam.y+beam.o.length, stop:guard.stopY, playerX:p.x, playerY:p.y, rebound:guard.rebound});
        marks.push([time(),'挡光',beams.at(-1)]);
        watched = guard;
      }
      frame++;
      if (phase ? frame===420 : torn && frame>=torn+53) {
        frame = 0;
        if (++phase===2) return true;
      }
    }
    return false;
  };
  rec.stats = () => ({
    crew:w.rescued, people:ledger.ship.data.crew, landed:w.chapterPath.bridgeCrew,
    route, entered, beams, lives:p.lives, counters:ledger.counters, swift:ledger.swift, decoy:w.paperDecoy.state,
    pillars:w.liveEnemies().filter(e => e.data.weakLabel==='供墨桩').map(e => e.hpFrac),
  });
}, 24);

assert.equal(result.crew,1);
assert.deepEqual(result.entered.crew,result.people);
assert.equal(result.people.length,result.crew);
assert.equal(1<<result.people[0],result.landed);
assert.equal(result.counters,2);
assert.equal(result.swift,true);
assert.equal(result.route.release,'swift');
assert.equal(result.route.armor,result.entered.armor);
assert.equal(result.pillars.length,2);
assert.ok(result.pillars.every(hp => hp>0 && hp<1),'两次接光应分别反伤两根桩');
assert.equal(result.lives,result.entered.lives);
assert.equal(result.decoy,'ready','挡光不应消耗纸替身');
assert.deepEqual(result.beams.map(b => Math.round(b.x)),[450,690]);
for (const b of result.beams) {
  assert.ok(Math.abs(b.y-b.stop)<1 && b.y<b.playerY);
  assert.ok(Math.abs(b.x-b.playerX)<12,'战机必须在这道光的正下方');
  assert.equal(b.rebound,true);
}
for (const id of ['boss:paper_swift','boss:cloud_tow']) assert.equal(result.events.filter(e => e.id===id).length,1);
