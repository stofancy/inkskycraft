// 普通九阵全程。固定阵号 1745，只用方向、集中、换色和鼠标笔画，不改玩家/敌人状态。
import assert from 'node:assert/strict';
import {record} from './record-game.mjs';

const result = await record(()=>{
  const g=window.__game, w=g.world, p=w.player, rec=window.recorder;
  const {key,marks,time}=rec;
  const down=new Set();
  function press(code,active) {
    if(!!active===down.has(code)) return;
    key(code,active);
    if(active) down.add(code); else down.delete(code);
  }
  const log=(...args)=>marks.push([+time().toFixed(2),...args]);
  let wave=-1, start=0, frame=0, choice=0, end=0, pen=null, lastCut=-180, lastPose='', lives=0;
  function stroke(duration,sample){
    if(!w.brush.pointerDown(1,...sample(0)))return;
    pen={duration,sample,age:0};
    lastCut=frame;
  }
  function steer(x,focus){
    const d=x-p.x;
    press('ArrowLeft',d<(focus?-2:-4));press('ArrowRight',d>(focus?2:4));
    press('ShiftLeft',focus);
  }
  g.onNineStart(1745);
  const n=w.nine;
  const pattern=[];
  let eclipse=0;
  rec.advance=steps=>{
    for(let i=0;i<steps;i++){
      frame++;
      if(g.state==='results'){
        for(const code of down)press(code,false);
        rec.tick();
        if(++end===120)return true;
        continue;
      }
      if(g.state==='growth'){
        if(!choice)for(const code of down)press(code,false);
        ++choice;
        press('Enter',choice===85);
        rec.tick();
        continue;
      }
      if(choice){press('Enter',false); choice=0;}
      if(wave!==n.index){
        wave=n.index;start=frame;lastPose='';
        log('开阵',wave+1,n.route[Math.floor(wave/3)].name,p.weapon,p.power,p.lives,p.ink.toFixed(2));
        pattern.push({wave:wave+1,at:time(),t:w.t});
      }
      const elapsed=frame-start,b=w.bossE;
      if(lives!==p.lives){
        lives=p.lives;
        log('余命',lives,Math.round(p.x),Math.round(p.y));
      }
      if(b?.data.hudHint && lastPose!==b.data.hudHint){
        lastPose=b.data.hudHint;
        log(lastPose,Math.round(b.hp),p.weapon,Math.round(p.x),w.grazeBurst.feathers,n.countered);
      }
      let aim=450,focus=false,gun=1;
      if(wave%3!==2){
        const flock=w.liveEnemies().filter(e=>!e.parent && e.y>70 && e.y<850 && w.targetable(e));
        const lead=flock.reduce((best,e)=>!best||e.y>best.y?e:best,null);
        if(lead)aim=lead.x;
        gun=wave<3?1:wave<6?2:3;
        if(lead&&!pen&&p.ink>.64 && frame-lastCut>100){
          const row=flock.filter(e=>Math.abs(e.y-lead.y)<92);
          if(row.length>=2 || elapsed>90){
            const x0=Math.max(10,Math.min(...row.map(e=>e.x))-80),x1=Math.min(890,Math.max(...row.map(e=>e.x))+80);
            const y=lead.y+6;
            stroke(16,k=>[x0+(x1-x0)*k,y+25*Math.sin(k*Math.PI)]);
          }
        }
      }else if(wave===2){
        if(b)aim=b.x;
        if(b?.data.charging && !n.countered && !pen){
          const {x,y}=b;
          stroke(32,k=>[x+82*Math.sin(2*Math.PI*k),y+78*Math.cos(2*Math.PI*k)-10]);
        }
        focus=b?.data.shotArmor>1;
      }else if(wave===5){
        gun=2;
        const shade=b?.children.find(e=>!e.dead);
        aim=!n.countered?(shade?.x??450-n.route[1].side*220):b?.x??450;
        focus=Math.abs(p.x-aim)<46;
      }else if(wave===8){
        gun=3;
        // 第一轮在翼内擦三羽。留半拍看清日蚀锁线，再以紫电回击。第二轮横移穿出光束。
        const lane=450+n.route[2].side*140;
        aim=!n.countered?lane:b?.x??450;
        eclipse=b?.data.charging?eclipse+1:0;
        if(n.countered&&eclipse>24)aim=450;
        focus=eclipse>=51 && w.grazeBurst.ready;
      }
      for(let j=1;j<=3;j++)press('Digit'+j,gun===j);
      steer(aim,focus);
      if(pen){
        const k=++pen.age/pen.duration;
        w.brush.pointerMove(1,...pen.sample(k),k>=1);
        if(k>=1||!w.brush.active)pen=null;
      }
      rec.tick();
      const row=pattern.at(-1);
      if(row && row.seal===undefined && n.marks.length>=row.wave){
        row.seal=n.marks[row.wave-1];
        row.battle=+(w.t-row.t).toFixed(2);
        row.lives=p.lives;
        row.gold=!!n.gold[Math.floor((row.wave-1)/3)];
      }
    }
    return false;
  };
  rec.stats=()=>({route:n.seed,pattern,score:w.score,graze:w.graze,lives:p.lives,stamps:n.marks,gold:n.gold});
},175);
assert.equal(result.route,1745);
assert.deepEqual(result.stamps,Array(9).fill(true));
assert.deepEqual(result.gold,[true,true,true]);
