// 从标题进演武，练完四式。不改玩家和敌人的状态，保留自动射击设置。
// npm run lab -- record counterplay --offline --compact
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, p = w.player, rec = window.recorder;
  const {key,marks,time} = rec;
  const scenes = [];
  const screen='.scr.on:not([aria-hidden]) ';
  const current=selector=>document.querySelector(screen+selector);
  let index=0, f=-180, stats, first, entered=false;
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
    {id:'fox',name:'截灯火',checkpoint:'W27',input() {
      stroke(115,23,u=>[278+145*u,561-9*Math.sin(u*Math.PI)]);
    }},
    {id:'mirror',name:'返镜瓣',checkpoint:'W33',input() {
      stroke(108,28,u=>[201+184*u,629-9*Math.sin(u*Math.PI)]);
    }},
    {id:'drum',name:'擦鼓星',checkpoint:'W01',input() {
      hold('ArrowUp',80,142);
      hold('ArrowRight',142,146);
      hold('ShiftLeft',170,172);
    }},
    {id:'coil',name:'破磁环',checkpoint:'W15',input() {
      stroke(113,38,u=>[164+344*u,534-24*u*u]);
    }},
  ];
  rec.preroll(()=>{
    g.toTitle();
    const menu=[...current('.title-menu').querySelectorAll('.mi')];
    menu.find(el=>el.querySelector('.ml').textContent==='演 武').click();
  },38);

  function start({id,name,checkpoint}) {
    if (!current('[data-reply="'+id+'"].on')) throw Error('没有选中'+name);
    marks.push([time(),name,checkpoint]);
    first=undefined;
    stats={checkpoint,linked:0,warning:0,missed:false,darts:0,feathers:0,launched:false};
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
    stats.lives=p.lives;
    stats.caught=w.riposte.count;
    stats.grazed=w.graze;
    if (p.firing || !p.autoFire) throw Error('练习只应临时停火');
  }
  rec.advance = stride => {
    for (let t=0;t<stride;t++) {
      if (rec.frame%10===0) rec.syncAnimations();
      if (index===0 && f===-129) current('[data-practice=replies]').click();
      if (f<0) {
        // SMIL 以墙钟播放。录制时也让招图跟随实战时钟。
        for (const svg of document.querySelectorAll(screen+'[data-reply] svg')) {
          svg.pauseAnimations();
          svg.setCurrentTime((f+(index===0?129:index===clips.length?144:100))/60);
        }
        rec.tick();
        if (++f===0 && index===clips.length) return true;
        continue;
      }
      if (f===0) start(clips[index]);
      hold('Enter',0,2);
      clips[index].input();
      rec.tick();
      if (w.reply) {
        entered=true;
        if (f===3 && w.currentCheckpoint!==stats.checkpoint) throw Error('进入了别的波次');
        observe();
      } else if (entered) {
        if (!current('.reply-note.passed') || !current('[data-reply="'+clips[index].id+'"] em'))
          throw Error(clips[index].name+'未完成 '+current('.reply-note')?.textContent);
        scenes.push({...stats, end:time()});
        index++;
        f=index===clips.length ? -144 : -100;
        entered=false;
        continue;
      } else if (f>3) throw Error('无法进入接弹练习');
      f++;
    }
    return false;
  };
  rec.stats=()=>({scenes,stamps:document.querySelectorAll(screen+'.reply-card em').length});
}, 34);

const [fire,mirror,star,coil]=result.scenes;
assert.equal(result.stamps,4);
assert.ok(result.scenes.every(s=>s.lives===3 && !s.missed));
assert.equal(fire.linked,3);
assert.ok(fire.cleared<180 && fire.firstCatch===1 && fire.firstDarts===1);
assert.equal(mirror.linked,2);
assert.ok(mirror.cleared<180 && mirror.firstCatch===1 && mirror.firstDarts===2);
assert.ok(star.feathers===3 && star.launched && star.grazed===1);
assert.ok(coil.warning===5 && coil.linked===5 && coil.firstCatch===5 && coil.darts>=5);
