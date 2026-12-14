// 纸龙四段。普通难度分段演武，单人、有限墨和泼墨，记录实际按键和每一笔的判定。
// node tools/record-paper-dragon.mjs 输出目录 [预览 URL] [--dry | --keyframes]
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, rec = window.recorder;
  const {key, marks, time} = rec;
  const scenes = [], p = w.player;
  let nextPen, hooked, lastReturn, stamps, torn, stagger, castAt, aim;
  function steer(direction) {
    if (direction===aim) return;
    if (aim) key(aim,false);
    if (direction) key(direction,true);
    aim = direction;
  }
  let phase = 1, f = -1, limit, ink, line, ledger, finish, previous;
  let enter = -1, crossed = false;
  const hold = (code, start, end = start + 2) => {
    if (f === start || f === end) key(code, f === start);
  };
  function draw(duration, sample) {
    if (!w.brush.pointerDown(1, ...sample(0))) {
      if (phase===4) return;
      throw Error('无法落笔 ' + time());
    }
    ink = {start:f, duration, sample};
    nextPen = f+duration+32;
    marks.push([time(),'起笔',phase,w.player.ink]);
  }
  // 追着龙节移枪。吐息时沿两股焰心之间飞，遇到反扑留下一发决死。
  let corridor;
  function chase(h,b) {
    if (f===castAt+2) key('KeyX',false);
    if (f%9===1) key('KeyE',false);
    if (!b?.enabled || b.phase!==4 || !p.alive) return steer(null);
    const hot = b.bodies.filter(v=>v.data.hot && w.targetable(v) && v.x>80 && v.x<820 && v.y>130 && v.y<930)
      .sort((a,b)=>b.data.heat-a.data.heat)[0];
    const jaw = h.frame===2 || b.exposed;
    const target = jaw || !hot ? h : hot;
    if (b.breath?.feeding) {
      const {x,y}=h.anchor('mouth');
      corridor={x:x+(p.y-y)/Math.tan(b.fireAxis),until:w.t+(p.y-y+64)/(408*Math.sin(b.fireAxis))};
    }
    const dodge = w.t<corridor?.until;
    if (!(f%(dodge?4:8))) {
      let x = Math.max(150,Math.min(750,target.x));
      if (dodge) x = corridor.x;
      else if ((b.move==='bite'||b.move==='cloud') && (b.warning||b.active))
        x = b.target.x<450 ? 700 : 200;
      else if (b.move==='tail' && (b.warning||b.active)) x = b.gap;
      steer(ink || Math.abs(p.x-x)<(dodge?18:35) ? null : p.x<x ? 'ArrowRight' : 'ArrowLeft');
    }
    if (ink && p.deathbombT>0) ink=null;
    if (ink || w.mantra.cast || f<=castAt+2) return;
    if (f%9===0 && w.moves.guardOpportunity) key('KeyE',true);
    if (p.bombs && p.deathbombT>0) {
      castAt=f;
      key('KeyX',true);
      marks.push([time(),p.deathbombT>0?'决死':'泼墨',Math.round(h.hp)]);
    } else if (!dodge && !b.shadow && f>nextPen && (jaw || hot) && target.x>80 && target.x<820 &&
               target.y>130 && target.y<930 && p.ink>=w.progression.brushMods.minInk) {
      const {x,y}=target;
      steer(null);
      draw(30,u=>[x+86*Math.sin(u*Math.PI*2),y-86*Math.cos(u*Math.PI*2)]);
      nextPen=f+184;
    }
  }
  rec.advance = stride => {
    if (f < 0) {
      rec.preroll(() => {
        g.toTitle();
        g.onTestStart({chapter:1,checkpoint:'SERPENT',bossPhase:phase,brushPower:phase===4?3:1,bombLevel:3,
          weapon:phase===4?'purple':'red',power:phase===4?6:1,missile:phase===4?2:0,
          companions:[],passives:[],god:false,fullInk:false,fullBombs:false});
        p.autoFire=phase!==3;
      }, [0,4,137,137,145][phase]);
      f = 0;
      limit = [0,558,420,1200,6000][phase];
      nextPen = 60;
      castAt = -10;
      stamps = 0;
      hooked = lastReturn = torn = stagger = null;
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
        hold('ArrowRight',320,372);
        hold('ArrowLeft',393,448);
      }
      if (phase === 2) {
        const chain = b?.harbor.chain;
        if (chain?.hooked && chain.cut===Infinity && !line) {
          hooked ??= f;
          if (f-hooked>=70) {
            line = chain;
            const [x,y] = line.line.slice(12,14);
            draw(26,u => [x-153+306*u,y+12-24*u]);
          }
        }
        if (line && !stagger && b.tether?.stagger>0 && Number.isFinite(line.cut)) {
          stagger=f;
          limit=f+132;
          marks.push([time(),'断链后仰']);
        }
        if (stagger) hold('ArrowRight',stagger+24,stagger+51);
      }
      if (phase === 3) {
        hold('ArrowLeft',0,33);
        if (r) {
          ledger = r;
          if (r.returning && lastReturn!==r.returning) {
            lastReturn=r.returning;
            stamps++;
            marks.push([time(),'夺印',stamps]);
          }
          if (!ink && r.canTrace && r.progress>.14 && stamps<2) {
            const {x,y}=r.stamp;
            draw(35,u=>[x+96*Math.sin(u*Math.PI*2),y+96*Math.cos(u*Math.PI*2)]);
          } else if (stamps===2 && !r.returning && r.left && !ink && f>=nextPen) {
            const {x,y}=r.focus.part;
            draw(24,u=>[x-128+256*u,y+7*Math.sin(Math.PI*u)]);
          }
          if (r.tearing && !torn) {
            torn=f;
            limit=f+66;
            marks.push([time(),'撕令',r.swift]);
          }
        }
      }
      if (phase === 4) {
        const gap=b?.passage;
        if (enter<0 && gap && gap.y>944 && gap.x<560 && gap.x>p.x) enter=f;
        if (enter>=0) hold('ArrowUp',enter,enter+24);
        if (gap?.crossed && !crossed) {
          crossed=true;
          marks.push([time(),'穿鳞回墨',p.ink]);
        }
        if (f>=(enter<0 ? 320 : enter+24)) chase(h,b);
        if (b?.burning >= 0 && !finish) {
          finish = h.data.bossResult;
          limit = Math.min(limit, f - f%2 + 426);
          marks.push([time(),'焚身',finish]);
        }
      }
      if (ink) {
        const u = (f-ink.start) / ink.duration;
        w.brush.pointerMove(1,...ink.sample(u),u===1);
        if (u===1) ink = null;
      }
      rec.tick();
      if (++f >= limit) {
        scenes.push({phase,seconds:f/60,lives:w.player.lives,chain:line?.hooked && !!stagger && Number.isFinite(line.cut),
          left:ledger?.left,swift:ledger?.swift,stamps,finish,crossed:phase===4 && crossed});
        f = -1;
        return ++phase > 4;
      }
    }
    return false;
  };
  rec.stats = () => ({scenes});
}, 130);
assert.equal(result.scenes.length,4);
assert.ok(result.scenes.every(s => s.lives === 3));
assert.ok(result.scenes[1].chain);
assert.equal(result.scenes[2].stamps,2);
assert.equal(result.scenes[2].left,0);
assert.ok(result.scenes[2].swift);
assert.ok(result.scenes[3].crossed,'第一轮盘身没有穿过青缝');
assert.equal(result.scenes[3].finish,'broken');
