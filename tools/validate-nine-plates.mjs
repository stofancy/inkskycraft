// 连续换阵。保留碰撞、掉命、自动拾取和选技，比较主动破阵与原地集中射击。
import assert from 'node:assert/strict';
import {prepareRecording, recordingBrowser} from './record-game.mjs';
import {playNine} from './lab/nine-player.mjs';

const url=process.argv.slice(2).find(arg=>!arg.startsWith('--')) ?? 'http://127.0.0.1:5173/';
const seeds=[1745,0,9999,20,38,424,2]; // 18 支编队各自遇上本域的两种先手
const pairs=[...seeds,13,10]; // 补三环配镜鱼、铜铃配纸伞
const lion=['brocade','rings','bells'], koi=['twin','parasol','cross'];
const colors=['red','blue','purple'];
const sweep=process.argv.includes('--sweep');
const browser=await recordingBrowser();

function stationary({seed,gun}) {
  const g=window.__game, w=g.world, {key,tick}=window.recorder;
  g.onNineStart(seed);
  const n=w.nine;
  let panel=0;
  key('Digit'+gun,true);
  key('Space',true);
  for(let frame=0; frame<60*175 && g.state!=='results'; frame++){
    if(frame===2)key('Digit'+gun,false);
    if(g.state==='growth'){
      if(++panel===1)key('Space',false); // 选招页要等战斗按键松开
      if(panel===40)key('Enter',true);
    }else if(panel){panel=0;key('Enter',false);key('Space',true);}
    tick();
  }
  key('Enter',false);
  key('Space',false);
  return {route:n.seed,weapon:w.player.weapon,finished:g.state==='results',
    stamps:n.marks,gold:n.gold,cleared:n.done};
}

// 同一招的多条弹路共用 gift。收集实战碰到的敌人与消弹数，空放有触发次数也不算。
function active() {
  const r=window.recorder, w=__game.world, n=w.nine, gifts=new Set(), missed=[];
  for(let frame=0;frame<12000;frame++){
    if(r.advance(1)){
      const attacks=Array.from(gifts,g=>({form:g.form,wave:g.wave+1,hits:g.seen.size,cleared:g.cleared}));
      return {...r.stats(),cleared:n.done,legs:n.route,attacks,missed};
    }
    for(const e of w.progression.echoes)if(e.gift)gifts.add(e.gift);
    if(n.marks[n.index]===false && missed.at(-1)?.wave!==n.index+1)
      missed.push({wave:n.index+1,name:w.stageName,defeated:n.defeated,quota:n.quota});
  }
  throw Error('九阵没有结束 '+__game.state+' '+w.currentCheckpoint);
}

async function trial(difficulty,gun=0,learn=true,debugSeed) {
  const page=await browser.newPage();
  try {
    const debug=debugSeed!==undefined, target=new URL(url);
    if(debug)target.searchParams.set('weapon','red');
    const errors=await prepareRecording(page,target.href,{width:960,height:720},{dry:true,seed:1745});
    const routes=debug?[debugSeed]:sweep && !gun && learn?pairs:seeds;
    const read=()=>page.evaluate(diff=>JSON.parse(localStorage.getItem('inksky.nine.v1.'+diff)),difficulty);
    const before=await read(), study=before?.study?.slice() ?? Array(9).fill(null);
    const slots=new Set(), earned=new Set();
    const coverage=new Set(), skills=new Set(), scores=[];
    for(const seed of routes){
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
        stats=await page.evaluate(active);
        const detail=difficulty+' '+seed+' '+stats.stamps.map(v=>Number(v)).join('')+' 余命 '+stats.lives;
        if(stats.missed.length)console.log(detail,'失印',stats.missed);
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
      const seals=stats.stamps.filter(Boolean).length;
      scores.push(seals);
      const {contact,ranked}=await page.evaluate(()=>({contact:__game.world.nine.contact,ranked:__game.world.ranked}));
      const book=await read(), label=difficulty+' '+seed;
      assert.equal(ranked,!debug,label+' 计分模式错误');
      if(!gun && learn){
        const [a,b]=stats.skills.map(t=>t.id.slice(5));
        assert.ok(lion.includes(a) && koi.includes(b),label+' 传招顺序错误');
        const slot=lion.indexOf(a)*3+koi.indexOf(b);
        slots.add(slot);
        const hit=form=>stats.attacks.some(g=>g.form===form && (g.hits || g.cleared));
        const mask=(hit(a)?1:0)|(hit(b)?2:0);
        if(mask!==3 || contact!==mask)
          console.log(label,'招谱',slot,{contact,mask,skills:stats.skills,attacks:stats.attacks});
        assert.equal(contact,mask,label+' 命中或消弹记录不符');
        const gold=seals===9 && stats.gold.every(Boolean);
        if(mask===3 && stats.cleared)earned.add(slot);
        if(!debug && stats.cleared && mask===3 && (!study[slot] || (gold && !study[slot].gold)))
          study[slot]={seed,gold};
      }else assert.equal(contact,0,label+' 未学传招却有命中');
      if(debug)assert.deepEqual(book,before,label+' 调试局改写了纪录');
      else{
        assert.equal(book.last.seed,seed,label+' 未保存本局');
        assert.deepEqual(book.study,study,label+' 招谱与实战不符');
      }
    }
    assert.deepEqual(errors,[]);
    if(debug)return;
    if(sweep && !gun && learn){
      assert.equal(slots.size,9,'配招未覆盖九格 '+[...slots]);
      assert.equal(earned.size,9,'没有实战打出全部九格 '+[...earned]);
    }
    if(!gun && learn)assert.equal(skills.size,6,'传招未覆盖 '+[...skills].join('/'));
    if(!gun)assert.equal(coverage.size,36,'请补齐没有试打的编队与先手组合');
    console.log(difficulty,gun?'原地集中 '+colors[gun-1]:learn?'阵主传招':'常规招式',routes.join(' / '),'得印',scores.join(' / '),'两招均命中或消弹',earned.size);
    return study.find(Boolean)?.seed;
  } finally {await page.close();}
}

try {
  const recorded=await trial('normal');
  assert.notEqual(recorded,undefined,'未有一局两招都命中或消弹');
  for(const gun of [1,2,3])await trial('normal',gun);
  if(sweep){
    await trial('normal',0,true,recorded);
    await trial('normal',0,false);
    for(const diff of ['easy','hard'])await trial(diff);
  }
} finally {await browser.close();}
