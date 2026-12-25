// 三幕满级横扫。实际演武入口、碰撞蒙版与消弹，普通难度不执笔、不泼墨、不主动切色。
// node tools/validate-wave-pressure.mjs [预览地址或离线 HTML] [--measure] [--out=明细.json]
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {runnerImport} from 'vite';
import {prepareRecording, recordingBrowser} from './record-game.mjs';

globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({matches:false});
const args=process.argv.slice(2);
const target=args[0] ?? 'http://127.0.0.1:5173/';
const url=/^(https?|file):/.test(target) ? target : pathToFileURL(target).href;

// 和正式演武共用波次映射。救援、雷柱和开场教学另有独立验收。
// 列入选路和灯市，单独列出，避免为了统计数字给补给段强塞敌弹。
const {module:{stage1Checkpoint,waveCheckpoint}}=await runnerImport('/src/stages/checkpoints.ts',{configFile:false});
const {module:{BULLET_SHAPES}}=await runnerImport('/src/gl/bullets.ts',{configFile:false});
const waves=[];
for (const chapter of [1,2,3]) {
  const {module}=await runnerImport('/src/stages/stage'+chapter+'.ts',{configFile:false});
  const list=module['STAGE'+chapter+'_ENCOUNTERS'];
  for (const [i,wave] of list.entries()) {
    if (wave.mission || wave.storm || (chapter===1 && wave.formation==='gate')) continue;
    const checkpoint=(chapter===1 ? stage1Checkpoint : waveCheckpoint)(i*2);
    const choice=wave.fork==='mouth' || wave.formation==='lantern';
    waves.push({chapter,checkpoint,choice});
  }
}
const browser=await recordingBrowser();
try {
  const page=await browser.newPage();
  const errors=await prepareRecording(page,url,{width:960,height:720},{seed:1745,dry:true});
  const data=await page.evaluate(waves=>{
    const g=window.__game,w=g.world,p=w.player,input=g.input;
    const routes={red:['R1','R4'],blue:['B1','B4'],purple:['T1','T4']};
    w.setDifficulty('normal');
    input.down=()=>false;
    function run(wave,color){
      const {chapter,checkpoint}=wave;
      g.toTitle();
      g.onTestStart({chapter,checkpoint,bossPhase:1,brushPower:1,bombLevel:1,companions:[],passives:[],
        god:false,fullBombs:false,fullInk:false});
      w.rng.s=1745;
      w.companions.setTestSelection(null);
      for(const c of w.companions.team)c.level=3;
      for(const id of [...routes[color],'Q1','Q4'])w.progression.talents.set(id,1);
      Object.assign(p,{x:450,y:955,invuln:100,entering:0,autoFire:true,power:8,missile:4,ink:1});
      p.setWeapon(color,false);
      input.axisX=input.axisY=0;
      const shots=new Set(),lower=new Set(),beams=new Set(),shapes=new Set();
      let frame=0,first,opponents=0;
      for(;frame<900;frame++){
        if(frame%6===0)input.axisX=Math.sign(450+216*Math.sin(frame/60*.88)-p.x);
        w.tick(1/60);
        // 成长和整备在下一段脚本开始前暂停世界，上一阵已结束。
        if(w.currentCheckpoint!==checkpoint || w.restLabel)break;
        opponents=w.contentStats.bodies;
        for(const b of w.bullets.list)if(!b.dead && b.age>=b.delay){
          shots.add(b.flightId);
          shapes.add(b.shape);
          if(b.y>=720)lower.add(b.flightId);
        }
        for(const l of w.lasers)if(!l.dead && l.t>=l.o.warn)beams.add(l);
        if(shots.size || beams.size)first??=frame;
      }
      if(!frame || frame>=900 || !opponents)throw Error([chapter,checkpoint,color,frame,w.currentCheckpoint,opponents].join('/'));
      return {...wave,color,opponents,seconds:+(frame/60).toFixed(2),first:first===undefined?null:+(first/60).toFixed(2),
        shots:shots.size,beams:beams.size,lower:lower.size,shapes:[...shapes]};
    }
    return waves.flatMap(wave=>Object.keys(routes).map(color=>run(wave,color)));
  },waves);
  assert.deepEqual(errors,[]);
  const file=args.find(a=>a.startsWith('--out='))?.slice(6);
  if(file)await writeFile(file,JSON.stringify(data,null,2)+'\n');
  // 焰心弹原是纸龙吐息用的，现在没有敌人发射。
  const used=BULLET_SHAPES.filter(s=>s!=='ember');
  const shapes=new Set(data.filter(r=>!r.choice).flatMap(r=>r.shapes));
  console.log('普通敌阵实际出现的弹形',BULLET_SHAPES.filter((_,i)=>shapes.has(i)).join(' '));
  if(!args.includes('--measure'))assert.deepEqual([...shapes].sort((a,b)=>a-b),used.map(s=>BULLET_SHAPES.indexOf(s)),'三幕敌阵遗漏弹形');
  for(const ch of [1,2,3]){
    const rows=data.filter(r=>r.chapter===ch);
    const combat=rows.filter(r=>!r.choice);
    const quiet=rows.filter(r=>r.first===null);
    const active=combat.filter(r=>r.first!==null);
    const crossing=combat.filter(r=>r.lower || r.beams);
    const mixed=combat.filter(r=>r.shapes.length>=2);
    console.log('第'+ch+'幕',rows.length+' 组，含选路补给。交战 '+combat.length+' 组，出手 '+active.length+
      ' 组，两种以上弹形 '+mixed.length+' 组，有光束发射或子弹飞入下方四成区域 '+crossing.length+' 组。未出手 '+quiet.map(r=>r.checkpoint+'-'+r.color).join(' '));
    if(args.includes('--measure'))continue;
    assert.ok(combat.length>50,'缺少本幕样本');
    assert.ok(new Set(combat.flatMap(r=>r.shapes)).size>=4,'敌弹外形过于集中');
    assert.ok(active.length>=combat.length*.7,'多数编队应有出招机会');
    assert.ok(crossing.length>=combat.length*.35,'远处的弹还没飞来就消失');
    for(const color of ['red','blue','purple']){
      const same=combat.filter(r=>r.color===color);
      assert.ok(same.filter(r=>r.first!==null).length>same.length*.5,ch+' '+color+' 可横扫半幕');
    }
  }
} finally {await browser.close()}
