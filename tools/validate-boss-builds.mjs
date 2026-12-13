// 同一批弱点使用两套成长搭配。按演武阶段独立起练，保留实体遮罩、实际墨耗和出招时机。
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {prepareRecording, recordingBrowser} from './record-game.mjs';

const args=process.argv.slice(2);
const target=args[0]??'http://127.0.0.1:5173/';
const url=/^(https?|file):/.test(target)?target:pathToFileURL(target).href;
const browser=await recordingBrowser();
try {
  const page=await browser.newPage();
  const errors=await prepareRecording(page,url,{width:960,height:720},{seed:1745,dry:true});
  const data=await page.evaluate(()=>{
    const g=window.__game, w=g.world, p=w.player, input=g.input;
    input.down=k=>k==='focus';
    w.setDifficulty('normal');
    const samples=[
      [2,'PAGODA',[3],5,2],[2,'MIRAGE',[1,2,3],6,3],
      [3,'LEIGONG',[1,2],8,3],[3,'KUN',[1,2,4],8,4],[3,'PENG',[1,2],8,4],
    ];
    function phase(chapter,checkpoint,bossPhase,power,missile,aim){
      g.toTitle();
      g.onTestStart({chapter,checkpoint,bossPhase,god:false,fullBombs:false,fullInk:false,
        brushPower:aim?3:2,bombLevel:1,companions:[],passives:[]});
      w.rng.s=1745;
      input.axisX=input.axisY=0;
      // 两卡原地划线与六卡跟靶。关掉外部救援和掉命干扰，禁止泼墨、补墨和跳招。
      w.companions.setTestSelection(null);
      for(const c of w.companions.team)if(c.kind==='chiyan'||c.kind==='moyuan')c.level=aim?3:1;
      Object.assign(p,{x:450,y:725,entering:0,invuln:999,ink:1,autoFire:true,power,missile});
      p.setWeapon('red',false);
      const passives=aim?['W1','W4','R1','R4','Q1','Q4']:['W1','W4'];
      for (const id of passives)w.progression.talents.set(id,1);
      const tick=()=>w.tick(1/60);
      for(let i=0;i<720&&!(w.bossE&&w.bossPhaseLimit);i++)tick();
      const b=w.bossE;
      if(!b || b.data.phase!==bossPhase || !(w.bossPhaseLimit>0))throw Error(checkpoint+' 阶段异常 '+[bossPhase,b?.data.phase,w.bossPhaseLimit,w.t]);
      const at=w.t, limit=w.bossPhaseLimit;
      let frames=0,lines=0,ready=0,pen;
      while(b.hp>0 && w.bossPhaseLimit && b.data.phase===bossPhase && frames<3600){
        const parts=w.liveEnemies().filter(n=>n!==b&&n.data.weakWeapon&&n.data.weakLabel&&n.data.weakLabel!=='虚珠'
          &&n.y>55&&n.alpha>.2&&n.x>30&&n.x<870&&(w.targetable(n)||n.data.cue==='arrayEye'));
        const n=parts[0]??(w.targetable(b)?b:null);
        if(aim&&frames%6===0)input.axisX=n&&Math.abs(p.x-n.x)>15?Math.sign(n.x-p.x):0;
        if(!pen&&n&&frames>=ready&&p.ink>.24){
          const xs=parts.map(e=>e.x);
          const a=Math.max(5,Math.min(n.x,...xs)-42), z=Math.min(895,Math.max(n.x,...xs)+42);
          if(w.brush.pointerDown(1,a,n.y)) {
            pen={a,z,y:n.y,step:0};
            ready=frames+(aim?29:69);
            lines++;
          }
        }
        if(pen && w.brush.active)w.brush.pointerMove(1,pen.a+(pen.z-pen.a)*++pen.step/9,pen.y,pen.step===9);
        if(!w.brush.active)pen=undefined;
        tick(); frames++;
        if(!Number.isFinite(b.hp))throw Error(checkpoint+' 血量异常');
      }
      return {checkpoint,bossPhase,aim,power,missile,lines,limit,seconds:+(frames/60).toFixed(2),
        battle:+(w.t-at).toFixed(2),broken:b.hp<=0,ink:+p.ink.toFixed(2)};
    }
    const out=[];
    for(const aim of [false,true])for(const [c,id,phases,power,missile] of samples){
      for(const n of phases)out.push(phase(c,id,n,power,missile,aim));
    }
    return out;
  });
  assert.deepEqual(errors,[]);
  const file=args.find(a=>a.startsWith('--out='))?.slice(6);
  if(file)await writeFile(file,JSON.stringify(data,null,2)+'\n');
  for(const aim of [false,true]){
    const rows=data.filter(row=>row.aim===aim);
    const early=rows.filter(r=>r.broken&&r.seconds<=5);
    console.log(aim?'六卡跟靶':'两卡站定',early.length,'/',rows.length,'在五秒内击破',
      rows.map(r=>r.checkpoint+r.bossPhase+' '+r.seconds+(r.broken?'':' 未破')).join('，'));
    if(args.includes('--measure'))continue;
    assert.ok(rows.every(r=>r.lines>0&&r.battle>0&&r.seconds<60),'没有实际交战 '+JSON.stringify(rows));
    assert.ok(early.length<=(aim?3:1),'连续横划速破过多 '+JSON.stringify(early));
    if(aim)assert.ok(rows.filter(r=>r.broken).length>=8,'跟打也难以及时过招');
  }
}finally{await browser.close();}
