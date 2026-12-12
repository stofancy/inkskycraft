// 百灯竞渡完整一局。按灯位飞行，穿过前几盏后用笔捞回较远的灯。全程使用正式普通难度与题面。
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(()=>{
  const g=window.__game, w=g.world, rec=window.recorder, p=w.player;
  const pressed=new Set();
  function hold(code,down) {
    if (pressed.has(code)===down) return;
    if (down) pressed.add(code); else pressed.delete(code);
    rec.key(code,down);
  }
  function steer(x,y) {
    hold('ArrowLeft',x<-4); hold('ArrowRight',x>4);
    hold('ArrowUp',y<-4); hold('ArrowDown',y>4);
  }
  rec.preroll(()=>g.onRaceStart(),0);
  const race=w.race;
  let index=-1, tail=0, path=[], pen;
  function act() {
    if (p.deathbombT>0) {
      hold('KeyX',p.deathbombT < .26);
      return;
    }
    hold('KeyX',false);
    const u=race.progress;
    if (race.index!==index) {
      index=race.index;
      rec.marks.push([rec.time().toFixed(2),index+1,race.lit,p.lives,p.ink.toFixed(2),p.bombs]);
    }
    hold('KeyV',index>0 && index%5===0 && u<.012);
    const route=race.lamps.filter(a=>a.taken<0);
    if (index%2===0) route.reverse();
    if (!pen && !race.perfect && u>.28 && (race.current>=2 || u>.49) && p.ink>.29 &&
        (index%4!==0 || u>.65 || index>=8)) {
      const a=route[0],x=a.x+(index%2===0?60:-60);
      if (w.brush.pointerDown(1,x,a.y)) {
        pen={x,y:a.y};
        path=route.slice();
      }
    }
    if (pen) {
      const target=path[0];
      const dx=target.x-pen.x,dy=target.y-pen.y;
      const k=Math.min(1,18/(Math.hypot(dx,dy)||1));
      pen.x+=k*dx; pen.y+=k*dy;
      if(k===1)path.shift();
      w.brush.pointerMove(1,pen.x,pen.y,!path.length);
      if(!w.brush.active)pen=undefined;
    }
    if (race.koi && !pen) {
      const f = race.koi;
      steer(f.x + f.side*47 - p.x, f.y - p.y);
    } else if (pen || !route.length) {
      const x=index%2===0?210:690;
      steer(x-p.x,788-p.y);
    } else {
      const l=route[0];
      steer(l.tx-p.x,l.ty-p.y);
    }
  }

  rec.advance=stride=>{
    for(let i=0;i<stride;i++) {
      if(g.state==='playing') act();
      else if(++tail===101) return true;
      rec.tick();
    }
    return false;
  };
  rec.stats=()=>({lit:race.lit,flown:race.flown,caught:race.caught,groups:race.groups,score:w.score,lives:p.lives,remaining:race.left});
},96);
assert.equal(result.remaining,0);
assert.equal(result.lit,100);
assert.ok(result.flown>=25);
assert.ok(result.caught>=10);
