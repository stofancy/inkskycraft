// 纸龙四段。普通难度分段演武，单人、有限墨和泼墨，记录实际按键和每一笔的判定。
// node tools/record-paper-dragon.mjs 输出目录 [预览 URL] [--dry | --keyframes]
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, rec = window.recorder;
  const {key, marks, time} = rec;
  const scenes = [];
  let phase = 1, f = -1, limit, ink, line, ledger, finish, previous;
  const hold = (code, start, end = start + 2) => {
    if (f === start || f === end) key(code, f === start);
  };
  function draw(duration, sample) {
    if (!w.brush.pointerDown(1, ...sample(0))) throw Error('无法落笔 ' + time());
    ink = {start:f, duration, sample};
    marks.push([time(),'起笔',phase,w.player.ink]);
  }
  rec.advance = stride => {
    if (f < 0) {
      rec.preroll(() => {
        g.toTitle();
        g.onTestStart({chapter:1,checkpoint:'SERPENT',bossPhase:phase,brushPower:1,bombLevel:3,
          companions:[],passives:[],god:false,fullInk:false,fullBombs:false});
      }, [0,20,137,137,145][phase]);
      f = 0;
      limit = [0,398,274,390,1490][phase];
      line = ledger = finish = ink = previous = null;
      marks.push([time(),'起段',phase]);
    }
    for (let i = 0; i < stride; i++) {
      const h = w.bossE, b = h?.data.paperBattle, r = b?.register;
      const action = [b?.phase,h?.data.action,b?.harbor.chain?.hooked,!!r?.stamp,r?.left].join('/');
      if (action !== previous) {
        marks.push([time(),action,Math.round(h?.hp),w.player.lives]);
        previous = action;
      }
      if (phase === 1) {
        hold('ArrowRight',252,312);
        hold('ArrowLeft',322,371);
      }
      if (phase === 2) {
        if (f === 116) {
          line = b.harbor.chain;
          const [x,y] = line.line.slice(12,14);
          draw(26,u => [x-153+306*u,y+12-24*u]);
        }
        hold('ArrowRight',165,192);
      }
      if (phase === 3) {
        hold('ArrowLeft',0,33);
        if (f === 174) {
          ledger = r;
          const {x,y} = r.stamp;
          draw(35,u => [x+96*Math.sin(u*Math.PI*2),y+96*Math.cos(u*Math.PI*2)]);
        }
        if (f === 239 || f === 296) {
          const {x,y} = r.rows.find(row => row.part.hp > 0).part;
          draw(24,u => [x-128+256*u,y+7*Math.sin(Math.PI*u)]);
        }
        hold('ArrowRight',340,370);
      }
      if (phase === 4) {
        hold('ArrowLeft',93,126);
        hold('ArrowRight',152,189);
        hold('KeyX',249);
        hold('ArrowRight',391,425);
        hold('ArrowLeft',500,540);
        if (b?.burning >= 0 && !finish) {
          finish = h.data.bossResult;
          limit = Math.min(limit, f - f%2 + 216);
          marks.push([time(),'焚身',finish]);
        }
      }
      if (ink) {
        const u = (f-ink.start) / ink.duration;
        w.brush.pointerMove(1,...ink.sample(u),u===1);
        if (u===1) ink = null;
      }
      rec.tick();
      if (++f === limit) {
        scenes.push({phase,seconds:f/60,lives:w.player.lives,chain:line?.hooked && Number.isFinite(line.cut),
          left:ledger?.left,finish});
        f = -1;
        return ++phase > 4;
      }
    }
    return false;
  };
  rec.stats = () => ({scenes});
}, 48);
assert.equal(result.scenes.length,4);
assert.ok(result.scenes.every(s => s.lives === 3));
assert.ok(result.scenes[1].chain);
assert.equal(result.scenes[2].left,0);
assert.equal(result.scenes[3].finish,'broken');
