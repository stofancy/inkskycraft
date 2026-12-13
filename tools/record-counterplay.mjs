// 普通演武，不带僚机和强化。关掉连射，四次只靠按键与拖笔接弹。
// npm run lab -- record counterplay --offline --compact
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, p = w.player, rec = window.recorder;
  const {key, marks, time} = rec;
  const scenes = [];
  let index=0, f=-1, stats, first;
  function hold(code, start, end) {
    if (f===start || f===end) key(code,f===start);
  }
  function stroke(start, steps, point) {
    if (f<start || f>start+steps) return;
    const [x,y] = point((f-start)/steps);
    if (f===start) {
      if (!w.brush.pointerDown(1,x,y)) throw Error('无法起笔 '+time());
    } else w.brush.pointerMove(1,x,y,f===start+steps);
  }
  const clips = [
    {name:'截一火，灭一排', chapter:1, checkpoint:'W27', frames:258, input() {
      stroke(120,30,u=>[325+186*u,553-12*Math.sin(u*Math.PI)]);
    }},
    {name:'截一瓣，返双矢', chapter:2, checkpoint:'W33', frames:246, input() {
      stroke(113,32,u=>[215+175*u,624-12*Math.sin(u*Math.PI)]);
    }},
    {name:'擦过鼓星，集中回击', chapter:3, checkpoint:'W01', frames:240, input() {
      hold('ArrowUp',83,145);
      hold('ArrowRight',145,148);
      hold('ShiftLeft',170,172);
    }},
    {name:'等磁环收拢，一笔返弹', chapter:3, checkpoint:'W15', frames:282, input() {
      stroke(110,38,u=>[164+344*u,534-24*u*u]);
      hold('ArrowLeft',214,236);
    }},
  ];
  function start({name,chapter,checkpoint}) {
    rec.preroll(()=>{
      g.toTitle();
      g.onTestStart({chapter,checkpoint,bossPhase:1,god:false,fullInk:false,
        fullBombs:false,brushPower:1,bombLevel:1,companions:[],passives:[]});
      p.autoFire=false;
    },2);
    if (w.currentCheckpoint!==checkpoint) throw Error('未进入演武 '+checkpoint);
    marks.push([time(),name,checkpoint]);
    f=0;
    first=undefined;
    stats={checkpoint, linked:0, warning:0, missed:false, darts:0, feathers:0, launched:false};
  }
  function observe() {
    let warning=0, linked=0;
    for (const b of w.bullets.list) {
      if (b.dead) continue;
      if (b.warning) warning++;
      if (b.counter) {
        first ??= b.counter;
        if (first===b.counter) linked++;
      }
    }
    stats.warning=Math.max(stats.warning,warning);
    stats.linked=Math.max(stats.linked,linked);
    if (first && !linked && !stats.cleared) {
      stats.cleared=f;
      stats.firstCatch=w.riposte.count;
      stats.firstDarts=w.riposte.darts.length;
    }
    stats.darts=Math.max(stats.darts,w.riposte.darts.length);
    stats.feathers=Math.max(stats.feathers,w.grazeBurst.feathers);
    stats.launched ||= !!w.grazeBurst.stroke;
    stats.missed ||= !p.alive || p.deathbombT>0;
  }
  rec.advance = stride => {
    const clip=clips[index];
    if (f<0) start(clip);
    const stop=Math.min(clip.frames,f+stride);
    while (f<stop) {
      clip.input();
      rec.tick();
      observe();
      f++;
    }
    if (f===clip.frames) {
      scenes.push({...stats, end:time(), caught:w.riposte.count, lives:p.lives, grazed:w.graze});
      index++;
      f=-1;
    }
    return index===clips.length;
  };
  rec.stats=()=>({scenes});
}, 20);

const [fire,mirror,star,coil]=result.scenes;
assert.ok(result.scenes.every(s=>s.lives===3 && !s.missed));
assert.equal(fire.linked,3);
assert.ok(fire.cleared<180 && fire.firstCatch===1 && fire.firstDarts===1);
assert.equal(mirror.linked,2);
assert.ok(mirror.cleared<180 && mirror.firstCatch===1 && mirror.firstDarts===2);
assert.ok(star.feathers===3 && star.launched && star.grazed===1);
assert.ok(coil.warning===5 && coil.caught>=5 && coil.darts>=5);
