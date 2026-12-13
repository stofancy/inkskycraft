// 真实敌弹擦身和按键边沿。不要靠设置充能数验证投射、换色、重置与保留。
import assert from 'node:assert/strict';
import {prepareRecording, recordingBrowser} from './record-game.mjs';

const browser = await recordingBrowser();
try {
  const page = await browser.newPage();
  const errors = await prepareRecording(page, process.argv[2] ?? 'http://127.0.0.1:5173/',
    {width:1440,height:900},{seed:1745,dry:true});
  const result = await page.evaluate(() => {
    const g = window.__game, w = g.world, p = w.player, art = w.grazeBurst;
    const {tick,key} = window.recorder;
    const step = n=>{for(let i=0;i<n;i++) tick();};
    const focus = down=>{ key('ShiftLeft',down); tick(); };
    const check = (ok,label)=>{ if(!ok) throw Error(label+' '+[g.state,w.graze,art.feathers,p.focus,w.t]); };
    g.onTestStart({chapter:1,checkpoint:'W07',bossPhase:1,god:false,fullInk:false,fullBombs:false,
      brushPower:1,bombLevel:1,companions:[],passives:[]});
    const reset = () => {
      w.resetStage();
      w.newGame();
      w.companions.setTestSelection([]);
      Object.assign(p,{x:450,y:970,autoFire:false,invuln:0,entering:0});
      check(!art.feathers&&!art.ready,'新一场留着旧羽');
    };
    const tank = (x,y,shield=false) => w.spawn({sprite:'e_chariot',hp:200,noCollide:true,invulnerable:shield},x,y);
    const pass = (x,y,hard=false)=>w.bullets.spawn(x,y,Math.PI/2,3,{color:'cyan',shape:'rice',hard});
    function load() {
      focus(true);
      pass(470,965); step(8);
      check(w.graze===1 && art.feathers===1,'同一枚重复擦弹');
      pass(430,970); pass(472,974); step(3);
      check(w.graze===3 && art.feathers===3 && p.focus,'持续集中时偷放回锋');
      focus(false);
    }
    const trials=[];
    for(const [i,color] of ['red','blue','purple'].entries()) {
      reset();
      const targets = color==='red' ? [tank(450,510),tank(294,510),tank(606,510)]
        : color==='blue' ? [tank(450,710),tank(450,539),tank(450,355,true),tank(450,160)]
        : [tank(450,690),tank(610,634),tank(728,442),tank(540,329),tank(302,371)];
      load();
      key('Digit'+(i+1),true); tick(); key('Digit'+(i+1),false); tick();
      check(art.ready&&p.weapon===color,'换色丢失蓄力');
      const label=w.hud(60);
      check(label.grazeReady && !label.focusing && label.feathers===3,'满羽提示不匹配');
      const live=pass(450,836), hard=pass(451,829,true);
      focus(true);
      check(!art.feathers&&!art.ready,'新按集中未发射');
      step(48);
      focus(false);
      const hits=targets.map(e=>Math.round((e.maxHp-e.hp)*100)/100);
      check(w.bullets.list.includes(hard),'清掉硬弹');
      check(w.bullets.list.includes(live)===(color==='purple'),'消弹范围错误');
      check(p.bombs===p.startBombs && p.lives===p.startLives,'误扣泼墨或生命');
      trials.push({color,hits});
    }

    reset();
    load();
    focus(true); focus(false);
    check(art.feathers===3&&!art.ready,'空场消耗金羽');
    const n=tank(450,550);
    w.challengeState={action:'focus',duration:2,remaining:2,elapsed:0,result:null};
    focus(true); focus(false);
    check(art.feathers===3 && n.hp===n.maxHp,'按集中反制误放回锋');
    w.challengeState=null;
    key('KeyC',true); focus(true);
    check(w.brush.active && art.feathers===3,'同时执笔和集中误耗金羽');
    key('KeyC',false); focus(false);
    w.resetStage();
    check(!art.feathers,'切幕没收掉蓄力');
    return trials;
  });
  assert.deepEqual(result.map(r=>r.hits),[[30,30,30],[46,46,0,0],[32,25,25,25,0]]);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
