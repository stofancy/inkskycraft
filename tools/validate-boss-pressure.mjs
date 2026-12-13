// 从普通难度演武分段起飞，走实际选牌、键盘、墨矢、受击和复飞。和免伤的火力靶场互补。
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {prepareRecording,recordingBrowser} from './record-game.mjs';

const args=process.argv.slice(2);
const target=args[0]??'http://127.0.0.1:5173/';
const url=/^(https?|file):/.test(target)?target:pathToFileURL(target).href;
const browser=await recordingBrowser();
try{
  const page=await browser.newPage();
  const errors=await prepareRecording(page,url,{width:960,height:720},{seed:1745,dry:true});
  const rows=await page.evaluate(()=>{
    const g=window.__game,w=g.world,p=w.player,r=recorder;
    w.setDifficulty('normal');
    // 鲲第三段单独选印。每幕两套不同配置打相同位置。
    const phases=[
      [1,'SERPENT',[1,2,3,4]],[1,'SPARROW',[1,2,3,4,5,6]],
      [2,'PAGODA',[1,2,3]],[2,'MIRAGE',[1,2,3,4,5]],
      [3,'LEIGONG',[1,2]],[3,'KUN',[1,2,4]],[3,'PENG',[1,2]],
    ];
    const colors={red:['R1','R4'],blue:['B1','B4'],purple:['T1','T4']};
    function kits(chapter,cards){
      if(chapter===1)return [[4,1,cards],[6,2,cards]];
      const slash=['W1','W4',...cards];
      if(chapter===2)return [[6,3,cards],[8,3,slash]];
      return [[8,1,cards],[8,4,[...slash,'Q1','Q4']]];
    }

    function fight(chapter,checkpoint,bossPhase,color,[power,missile,route],y){
      g.toTitle();
      g.onTestStart({chapter,checkpoint,bossPhase,god:false,fullInk:false,fullBombs:false,
        brushPower:1,bombLevel:1,companions:[],passives:[]});
      w.companions.setTestSelection(null);
      w.rng.s=1745;
      let seed=1745;
      Math.random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
      Object.assign(p,{power,missile,autoFire:true,y});
      p.setWeapon(color,false);
      for(const [i,id] of route.entries()){
        const tree=w.progression;
        if(!tree.claimChoice(1+Math.floor(i/3),1+i%3))throw Error('不能选招 '+route);
        const offered=tree.offerTalents().map(t=>t.id);
        if(!tree.choose(id))throw Error('未能从 '+offered+' 选取 '+id);
      }

      r.key('ShiftLeft',true);
      for(let i=0;i<720&&!(w.bossE&&w.bossPhaseLimit);i++)r.tick();
      const boss=w.bossE,at=w.t,lives=p.lives,start=[p.x,p.y];
      if(!boss||boss.data.phase!==bossPhase||!(w.bossPhaseLimit>0)||p.x!==450||p.y!==y)
        throw Error('起点异常 '+[chapter,checkpoint,bossPhase,boss?.data.phase,start,w.bossPhaseLimit]);
      const hp=boss.hp;
      let f=0,hit=false,peak=0,shotAt=null;
      while(w.bossPhaseLimit&&boss.hp>0&&boss.data.phase===bossPhase&&g.state==='playing'){
        if(++f>2800)throw Error('交战未结束 '+[checkpoint,bossPhase,color,power,y]);
        r.tick();
        if(p.deathbombT||!p.alive||p.lives<lives)hit=true;
        const hot=w.lasers.length+w.bulletCount();
        if(hot&&shotAt===null)shotAt=+(w.t-at).toFixed(2);
        peak=Math.max(peak,hot);
      }
      r.key('ShiftLeft',false);
      // 输入时长含受击减速。只认本段击破，停火、耗尽残机均不算。
      return {chapter,checkpoint,bossPhase,color,power,missile,route,y,hp,peak,shotAt,
        t:+(w.t-at).toFixed(2),seconds:+(f/60).toFixed(2),hit,dead:lives-p.lives,win:boss.hp<=0,start};
    }

    const rows=[];
    for(const [chapter,checkpoint,ns] of phases)for(const n of ns){
      for(const [color,cards] of Object.entries(colors))for(const kit of kits(chapter,cards)){
        for(const y of [720,930,1050])rows.push(fight(chapter,checkpoint,n,color,kit,y));
      }
    }
    return rows;
  });
  assert.deepEqual(errors,[]);
  const file=args.find(a=>a.startsWith('--out='))?.slice(6);
  if(file)await writeFile(file,JSON.stringify(rows,null,2)+'\n');
  const quick=r=>r.win&&!r.hit&&r.seconds<=5;
  const ids=a=>a.map(r=>[r.checkpoint+r.bossPhase,r.color,r.power,r.missile,r.y,r.seconds].join('/')).join(' ');
  for(const chapter of [1,2,3]){
    const sample=rows.filter(r=>r.chapter===chapter);
    const fast=sample.filter(quick);
    const silent=sample.filter(r=>r.win&&!r.peak);
    const clean=sample.filter(r=>r.win&&!r.hit);
    console.log('第'+chapter+'幕',sample.length,'组，受击',sample.filter(r=>r.hit).length,
      '无伤击破',clean.length,'其中五秒内',fast.length,'未见弹或光束就击破',silent.length,ids(fast));
    assert.equal(sample.length,[0,180,144,126][chapter]);
    assert.ok(sample.every(r=>r.hp>0&&r.seconds>0),'空跑 '+chapter);
    if(args.includes('--measure'))continue;
    assert.ok(!silent.length,'首领未出手 '+ids(silent));
    assert.ok(fast.length<=sample.length*.05,'无伤速破过多 '+ids(fast));
    assert.ok(clean.length<=sample.length*.6,'站桩已可无伤应付大多数局面 '+chapter);
  }
  if(!args.includes('--measure')){
    const early=rows.filter(r=>r.power===4&&quick(r));
    assert.ok(early.length<=3,'初期几次强化后站桩就能扫过 '+ids(early));
  }

  const loops=args.find(a=>a.startsWith('--loops='))?.slice(8);
  if(loops || !args.includes('--measure')){
    const result=await page.evaluate(copperCircles,!!loops);
    assert.deepEqual(errors,[]);
    if(loops)await writeFile(loops,JSON.stringify(result,null,2)+'\n');
    const rush=s=>s.run.length===6 && s.run.every(v=>v.broken&&!v.hit&&v.seconds<=5);
    const log=s=>s.run.map(v=>v.seconds+(v.hit?' 受击':'')).join(' / ');
    for(const power of [4,6]){
      const [repeat,plain,alone,aim]=result.variants.filter(s=>s.power===power);
      const grid=result.grid.filter(s=>s.power===power);
      console.log(power+'级雷弧固定圈',log(repeat),'主动诱撞',log(aim));
      if(grid.length)console.log('六段均在五秒内无伤击破',grid.filter(rush).length,'/',grid.length);
      if(args.includes('--measure'))continue;
      assert.ok(!rush(repeat)&&!rush(alone)&&!rush(plain),'原地重复同一个圈跳过整场 '+log(repeat));
      assert.ok(aim.run[2]?.lured && !aim.run[2].hit && aim.run[2].broken,'按青带诱撞后未能安全破甲 '+log(aim));
      if(grid.length)assert.ok(grid.filter(rush).length<grid.length/2,'固定画圈仍然普遍绕过破招');
    }
  }
}finally{await browser.close();}

// 避免分段起练掩盖跨段留圈。云梭剩一面帆，墨、断翼、伤害和掉落都从第一段继承。
// 六段都用同样的圈，只有主动诱撞那一组在第三段向左引雀，红线锁定后回中。
function copperCircles(sweep) {
  const g=window.__game,w=g.world,p=w.player,r=recorder;
  w.setDifficulty('normal');
  function play({power, radius, steps, interval, crew=3, draw=true, aim=false, weapon='purple', y=350}) {
    g.toTitle();
    const missile=power===4?1:2;
    g.onTestStart({chapter:1,checkpoint:'SPARROW',bossPhase:1,power,missile,weapon,brushPower:2,bombLevel:1,
      god:false,fullBombs:false,fullInk:false,companions:[],passives:[]});
    w.companions.setTestSelection(null);
    w.rng.s=1745;
    let seed=1745;
    Math.random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
    Object.assign(p,{x:450,y:720,entering:0,ink:.75,autoFire:true});
    const route=['W2','W4',weapon==='purple'?'T1':'R1'];
    for(const [i,id] of route.entries()) {
      const tree=w.progression;
      if(!tree.claimChoice(1,i+1))throw Error('不能选招 '+id);
      const offered=tree.offerTalents().map(t=>t.id);
      if(!tree.choose(id))throw Error('未能从 '+offered+' 中选取 '+id);
    }
    w.recordRescue(crew);
    w.chapterPath.cloudShip={armor:2,release:'free'};
    r.key('ShiftLeft',true);
    let direction=0;
    function steer(d) {
      if(d===direction)return;
      if(direction)r.key(direction<0?'ArrowLeft':'ArrowRight',false);
      if(d)r.key(d<0?'ArrowLeft':'ArrowRight',true);
      direction=d;
    }
    const run=[],lives=p.lives;
    for(let phase=1;phase<=6;phase++){
      for(let i=0;i<1200&&(!w.bossPhaseLimit||w.bossE?.data.phase!==phase);i++)r.tick();
      const b=w.bossE;
      if(!b||b.data.phase!==phase||!w.bossPhaseLimit||w.rescued!==crew||!w.chapterPath.cloudShip)
        throw Error('铜雀阶段或救援异常 '+[b?.data.phase,w.rescued,w.chapterPath.cloudShip]);
      if(phase===1&&(p.power!==power||p.missile!==missile||p.weapon!==weapon||p.invuln>0))
        throw Error('装备或受击异常 '+[p.power,p.missile,p.weapon,p.invuln]);
      const hp=b.hp,ink=p.ink;
      let n=0,ready=0,pen=0,strokes=0,hit=false;
      let lured=false;
      const point=i=>[450+radius*Math.cos(2*Math.PI*i/steps),y+radius*Math.sin(2*Math.PI*i/steps)];
      while(b.hp>0&&b.data.phase===phase&&w.bossPhaseLimit&&n<2400){
        if(aim&&phase===3){
          const post=w.enemies.find(e=>!e.dead && e.def.sprite==='s2_node'&&e.data.decorative);
          lured ||= post?.data.weakWeapon==='red';
          steer(!lured && p.x>240 ? -1 : lured && p.x<447 ? 1 : 0);
        }
        if(draw&&!pen&&n>=ready&&p.ink>w.progression.brushMods.minInk&&w.brush.pointerDown(1,...point(0))){
          pen=1;
          ready=n+interval;
          strokes++;
        }
        if(pen){
          w.brush.pointerMove(1,...point(pen),pen===steps);
          pen=w.brush.active?pen+1:0;
        }
        n++;
        r.tick();
        if(p.deathbombT||!p.alive||p.lives<lives){ hit=true; break; }
      }
      steer(0);
      run.push({phase,seconds:+(n/60).toFixed(3),hit,broken:b.hp<=0,strokes,hp,left:+b.hp.toFixed(1),ink:+ink.toFixed(3),
        wing:w.chapterPath.sparrowWingHp, finish:[+p.x.toFixed(0),+p.y.toFixed(0)],lured});
      if(hit||b.hp>0)break;
    }
    r.key('ShiftLeft',false);
    return {power,missile,weapon,route,crew,draw,aim,radius,steps,interval,y,run};
  }
  const variants=[];
  for (const power of [4,6]){
    const base={power,radius:power===4?195:180,interval:power===4?210:196,steps:26};
    for (const opts of [{},{draw:false},{crew:0},{aim:true},{weapon:'red',y:260}])
      variants.push(play({...base,...opts}));
  }
  const grid=[];
  if(sweep)for(const power of [4,6])for(const radius of [165,180,195])for(const steps of [22,26,30])
    for(const interval of [196,210])grid.push(play({power,radius,steps,interval}));
  return {variants,grid};
}
