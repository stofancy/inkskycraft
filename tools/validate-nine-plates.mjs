// 连续换阵。保留碰撞、掉命、自动拾取和选技，比较主动破阵与原地集中射击。
import assert from 'node:assert/strict';
import {prepareRecording, recordingBrowser} from './record-game.mjs';
import {playNine} from './lab/nine-player.mjs';

const url=process.argv[2] ?? 'http://127.0.0.1:5173/';
const seeds=[1745,0,9999,20,38,424,2]; // 18 支编队各自遇上本域的两种先手
const colors=['red','blue','purple'];
const sweep=process.argv.includes('--sweep');
const browser=await recordingBrowser();

function stationary({seed,gun}) {
  const g=window.__game, w=g.world, {key,tick}=window.recorder;
  g.onNineStart(seed);
  const n=w.nine;
  let panel=0;
  key('Digit'+gun,true);
  key('ShiftLeft',true);
  for(let frame=0; frame<60*175 && g.state!=='results'; frame++){
    if(frame===2)key('Digit'+gun,false);
    if(g.state==='growth'){
      if(++panel===30)key('Enter',true);
    }else if(panel){panel=0;key('Enter',false);}
    tick();
  }
  key('Enter',false);
  key('ShiftLeft',false);
  return {route:n.seed,weapon:w.player.weapon,finished:g.state==='results',
    stamps:n.marks,gold:n.gold,cleared:n.done};
}

async function trial(difficulty,gun=0,learn=true) {
  const page=await browser.newPage();
  try {
    const errors=await prepareRecording(page,url,{width:960,height:720},{dry:true,seed:1745});
    const coverage=new Set(), skills=new Set(), scores=[];
    for(const seed of seeds){
      await page.evaluate(diff=>{
        if(__game.state!=='title')__game.toTitle();
        __game.world.setDifficulty(diff);
      },difficulty);
      let stats;
      if(gun){
        stats=await page.evaluate(stationary,{seed,gun});
        assert.equal(stats.weapon,colors[gun-1]);
        assert.ok(stats.finished,'站桩未到结算 '+seed);
        assert.ok(!stats.cleared,'站桩也能过九阵 '+seed+' '+stats.weapon);
      }else{
        await page.evaluate(playNine,seed,learn);
        stats=await page.evaluate(async()=>{
          const r=window.recorder;
          for(let i=0;i<10;i++){
            if((await r.capture(1200)).done){
              const n=__game.world.nine;
              return {...r.stats(),cleared:n.done,legs:n.route};
            }
          }
          throw Error('九阵没有结束 '+__game.state+' '+__game.world.currentCheckpoint);
        });
        const detail=difficulty+' '+seed+' '+stats.stamps.map(v=>Number(v)).join('')+' 余命 '+stats.lives;
        assert.ok(stats.cleared && stats.stamps.length===9,'未打过九阵 '+detail);
        assert.ok(stats.stamps.filter(Boolean).length>=8,'错过两枚以上的印 '+detail);
        assert.deepEqual(stats.gold,[true,true,true],'阵主无法夺金 '+detail);
        if(learn && difficulty==='normal' && seed===9999) {
          assert.ok(stats.pattern[6].order && stats.pattern[6].seal,'击破战鼓后未收令');
        }
        assert.equal(stats.skills.length,2);
        for(const art of stats.skills){
          assert.equal(art.id.startsWith('nine-'),learn,difficulty+' '+seed+' 选招有误 '+art.name);
          if(learn)assert.ok(art.triggers>0,difficulty+' '+seed+' 未用到 '+art.name);
          skills.add(art.id);
        }
        for(const leg of stats.legs)for(const [id] of leg.waves)coverage.add([leg.name,id,leg.side].join('/'));
      }
      assert.equal(stats.route,seed);
      scores.push(stats.stamps.filter(Boolean).length);
    }
    if(!gun && learn)assert.equal(skills.size,6,'传招未覆盖 '+[...skills].join('/'));
    if(!gun)assert.equal(coverage.size,36,'请补齐没有试打的编队与先手组合');
    assert.deepEqual(errors,[]);
    console.log(difficulty,gun?'原地集中 '+colors[gun-1]:learn?'阵主传招':'常规招式',seeds.join(' / '),'得印',scores.join(' / '));
  } finally {await page.close();}
}

try {
  await trial('normal');
  for(const gun of [1,2,3])await trial('normal',gun);
  if(sweep){
    await trial('normal',0,false);
    for(const diff of ['easy','hard'])await trial(diff);
  }
} finally {await browser.close();}
