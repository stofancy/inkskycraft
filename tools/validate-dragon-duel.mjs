// node tools/validate-dragon-duel.mjs [URL 或离线 HTML] [--sweep | --moves] [--measure] [--out=duel.json]
// 普通演武从第一段打到离场判定。真图集、键盘和跨帧画笔，跳过绘制与声音。
// 默认两只演武伙伴，固定跟靶，不估计通关率。每组只在入场装配，掉命和原地续战照常扣火力。
import assert from 'node:assert/strict';
import {duel, red} from './dragon-duel.mjs';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {prepareRecording, recordingBrowser} from './record-game.mjs';

const args = process.argv.slice(2);
const target = args.find(a => !a.startsWith('--')) ?? 'http://127.0.0.1:5173/';
const url = /^(https?|file):/.test(target) ? target : pathToFileURL(target).href;
const kits = [
  {...red, id:'red'},
  {...red, id:'slash', missile:3, passives:['W1','W4','R1'], slash:true},
  {...red, id:'cast', cast:true},
  {...red, id:'blue', weapon:'blue', passives:['B1','B4','W1']},
  {...red, id:'purple', weapon:'purple', passives:['T1','T4','W1']},
  {...red, id:'max', power:8, missile:4, brushPower:5, bombLevel:5, cast:true, slash:true,
    passives:['R1','R4','W1','W4','Q1','Q4','I2','I4']},
];

// 日常六套，另可单跑 54 局三档难度和 30 局精准追击。后者一半关闭受击，测掉命降级前的上限。
const sweep = args.includes('--sweep'), moves = args.includes('--moves');
assert.ok(!moves || !sweep, '招式与难度扫描请分开运行');
const scenarios = new Map([[3707,2889331102],[12943,1083014818]]);
function* routes() {
  // 四位同伴、不同掉落与招式。特别检查贴卷横划和重墨回锋有没有顺带磨穿侧印。
  if (moves) {
    for (const scenario of scenarios.keys()) for (const height of [520,910]) for (const power of [4,6,8]) {
      for (const [weapon,school] of [['red','R'],['blue','B'],['purple','T']]) for (const tactics of ['aim','cut','team']) {
        const extra = power===4 ? [] : power===6 ? ['Q1'] : ['W1','W4','Q1','Q4','I2','I4'];
        yield {
          id:[weapon,power,tactics,scenario].join('-'), scenario, tactics, height, weapon, power,
          missile:power===4 ? 1 : power===6 ? 3 : 4, brushPower:power===4 ? 1 : power===6 ? 2 : 5,
          bombLevel:power===4 ? 2 : power===6 ? 3 : 5, passives:[school+'1',school+'4',...extra],
          companions:['chiyan','moyuan','laodun','suanpan'], pursue:true, cast:power>4, slash:power===8,
        };
      }
    }
    return;
  }
  if (!sweep) { yield* kits; return; }
  for (const difficulty of ['easy','normal','hard']) for (const height of [510,690,1070]) {
    for (const kit of kits) yield {...kit,difficulty,height};
  }
  const pursuit = [
    {...red,id:'ch1',power:4,missile:1,bombLevel:2,brushPower:2},
    {...red,id:'ch1-6',power:6,missile:3,bombLevel:3,brushPower:2,cast:true},
    ...kits.filter(k=>['red','blue','purple'].includes(k.id)).map(k=>({
      ...k,id:'burst-'+k.id,power:8,missile:4,brushPower:5,bombLevel:5,cast:true,
      passives:[...k.passives,'Q1','Q4','W4','I2','I4'],
    })),
  ];
  for (const height of [485,680,870]) for (const kit of pursuit) for (const god of [false,true]) {
    yield {...kit,height,god,pursue:true};
  }
}

const browser = await recordingBrowser();
try {
  const page = await browser.newPage();
  const errors = await prepareRecording(page,url,{width:960,height:720},{seed:1745,dry:true});
  const rows = [];
  for (const kit of routes()) {
    const row = await page.evaluate(duel,kit);
    assert.equal(row.difficulty,kit.difficulty ?? 'normal');
    rows.push(row);
    const name = (sweep || moves) ? [row.id,row.difficulty,row.height,row.god?'无敌':'受击'].join('/') : row.id;
    console.log(name, '战斗秒/输入秒/出招数', row.bars.map(b=>
      [b.seconds,b.inputSeconds,b.actions.length].join('/')+(b.broken?' 击破':' 超时')).join('，'),
      '掉命/续关',row.deaths+'/'+row.continues,'主动/决死',row.casts+'/'+row.rescues);
  }
  const file = args.find(a=>a.startsWith('--out='))?.slice(6);
  if (file) await writeFile(file,JSON.stringify(rows,null,2)+'\n');
  assert.deepEqual(errors,[]);
  const measure = args.includes('--measure');
  assert.equal(rows.length,moves ? 108 : sweep ? 84 : kits.length);
  for (const row of rows) {
    const path = [row.id,row.difficulty,row.height,row.god?'无敌':'受击'].join('/');
    assert.deepEqual(row.bars.map(b=>b.phase),[1,2,3,4],path);
    if (!measure) assert.equal(row.dropSeed,moves ? scenarios.get(row.scenario) : 3918500348,path+' 掉落序列不一致');
    for (const b of row.bars) {
      const name = path+' 第'+b.phase+'段';
      assert.ok(b.seconds>0 && b.inputSeconds>0 && typeof b.broken==='boolean',name);
      const j = b.journal;
      if (measure && !j) continue;
      assert.ok(j && j.hp===b.hp && Math.abs(j.seconds-b.seconds)<.05 &&
        Math.abs(j.inputSeconds-b.inputSeconds)<.05,name+' 战报计时或血量不符');
      assert.equal(j.result,b.broken ? b.phase===3 ? 'cut' : 'broken' : 'survived',name);
      if (measure) continue;

      const damage = Object.values(j.damage).reduce((sum,n)=>sum+n,0);
      assert.ok(Math.abs(j.hp-j.remaining-damage)<.1,name+' 扣血与来源之和不符 '+JSON.stringify(j));
      assert.ok(b.broken && b.actions.length,name+' 未击破或没看到出招');
      if (moves) {
        assert.ok(!row.god && b.inputSeconds>5,name+' 无敌或五秒内结束');
        if (b.inputSeconds<=10) {
          // 少量墨池余伤不能解释速破。要么泼墨实扣至少四分之一，要么确实见招反制。
          const countered=b.actions.length>=2 && b.used?.includes('guard') && j.damage.counter>=j.hp*.2;
          assert.ok(row.options.power>4 && (j.damage.mantra>=j.hp*.25 || countered),
            name+' 缺少消耗或反击就十秒内打穿');
        }
      } else if (b.phase!==3) {
        assert.ok(b.inputSeconds>10,name+' 十秒内就打穿了整段');
        if (!sweep) assert.ok(b.inputSeconds>11 && b.actions.length>=2,name+' 缺少交锋 '+JSON.stringify(b));
      }
      if (b.phase!==3) continue;
      // 只朝名签横划。精准双截、对准射印的捷径在 validate-paper 中另测。
      const first = b.stamps?.[0], labels = j.events.map(e=>e.label);
      assert.ok(labels.includes('云梭除名') && labels.includes('朱雀除名'),name+' 名签未分别除名');
      assert.ok(first?.side && !first.onAxis && first.left>0,name+' 未瞄印却击碎侧印 '+JSON.stringify(first));
      if (moves) continue;
      if (sweep) {
        assert.ok(b.inputSeconds>10 || b.rescues>0,name+' 未用决死泼墨就跳过查封令');
        continue;
      }
      assert.ok(b.inputSeconds>10 && b.actions.filter(a=>a.move==='stamp').length>=2,name+' 跳过了查封令');
      const chase = labels.indexOf('官印追朱雀'), ship = labels.indexOf('官印压云梭');
      assert.ok(chase>=0 && ship>chase,name+' 缺少追人再压船');
      const firstStamp = labels.slice(chase,ship);
      assert.ok(!firstStamp.some(label=>label==='圈夺官印' || label==='击碎官印'),name+' 未瞄印却截下了侧印');
      // 决死泼墨可能先烧掉追击目标。撤印与落印均须有明确的事件顺序。
      const withdrawn = firstStamp.indexOf('除名撤印'), burned = firstStamp.indexOf('朱雀除名');
      assert.ok(firstStamp.includes('官印落地') || (burned>0 && withdrawn>burned &&
        firstStamp.slice(0,burned).some(label=>label.includes('决死泼墨'))),
        name+' 首印既未落地，也没有先泼墨解除对应名签 '+JSON.stringify(firstStamp));
    }
  }
  if (!measure) {
    assert.ok(rows.some(r=>r.casts>0) && rows.some(r=>r.rescues>0),'缺少主动或决死泼墨');
    if (!moves) assert.ok(rows.find(r=>r.id==='slash').bars[0].strokes>1,'未连续落笔');
    if (moves) {
      const bars = rows.flatMap(r=>r.bars);
      assert.deepEqual(new Set(bars.flatMap(b=>b.used ?? [])), new Set(['cut','dash','assist','guard']));
      const quick = bars.filter(b=>b.inputSeconds<=10);
      console.log(rows.length+' 局 · '+bars.length+' 段，十秒内击破 '+quick.filter(b=>b.phase!==3).length+
        ' 段，十秒内除名 '+quick.filter(b=>b.phase===3).length+' 次');
    } else if (sweep) {
      assert.equal(rows.filter(r=>r.god && !r.deaths).length,15,'无敌对照组错误');
      const bars = rows.flatMap(r=>r.bars);
      console.log(rows.length+' 局 · '+bars.length+' 段，十秒内击破 '+bars.filter(b=>b.phase!==3 && b.inputSeconds<=10).length+
        ' 段，决死泼墨十秒内除名 '+bars.filter(b=>b.phase===3 && b.inputSeconds<=10).length+' 次');
    } else {
      // 重练前完整走一遍退场。多推进的焚身帧不能把下一局云梭的拦弹时点带偏。
      const fullReplay = async kit => {
        await page.evaluate(duel,{...kit,film:true});
        return page.evaluate(()=>{
          const r=window.recorder;
          for (let i=0;i<360;i++) {
            if (r.advance(60)) return r.stats().duel.bars.map(b=>b.journal);
          }
          throw Error('重练未正常退场');
        });
      };
      for (const [i,kit] of kits.entries()) {
        const again=await fullReplay(kit);
        assert.deepEqual(again,rows[i].bars.map(b=>b.journal),kit.id+' 重练时战报发生漂移');
      }
      assert.ok(rows.filter(r=>r.bars[2].journal.events.some(e=>e.label==='官印落地')).length>=5,
        '不瞄侧印时，至少五套配装应承受第一次砸印');
      for (const n of [1,2,4]) {
        const seen = rows.filter(r=>r.bars[n-1].inputSeconds>15 && r.bars[n-1].actions.length>=2);
        assert.ok(seen.length>=rows.length*2/3,'第'+n+'段多数配装应有十五秒以上及两次出招机会，达标 '+seen.length+'/'+rows.length);
      }
    }
  }
} finally { await browser.close(); }
