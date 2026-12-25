// 九阵试锋。先从标题实按入口、换阵和重试，再固定战况验证计印、转场和独立纪录。
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {prepareRecording, recordingBrowser} from './record-game.mjs';
import {playNine} from './lab/nine-player.mjs';

const url = process.argv[2] ?? 'http://127.0.0.1:5173/';
const out = process.argv[3];
if (out) mkdirSync(out,{recursive:true});
const browser = await recordingBrowser();
const panel = '.scr.on.nine-panel:not([aria-hidden])';
const action = n=>panel+' nav button:nth-child('+n+')';
try {
  for (const mobile of [false,true]) {
    const page = await browser.newPage();
    const view = mobile ? {width:390,height:844,hasTouch:true,isMobile:true} : {width:1440,height:900};
    const errors = await prepareRecording(page,url,view,{seed:1745});
    await page.evaluate(()=>{
      const g=window.__game, w=g.world, p=w.player, rec=window.recorder;
      window.frames=n=>{
        rec.syncAnimations();
        for(let i=0;i<n;i++){
          rec.tick();
          if(i%12===0)rec.syncAnimations();
        }
        rec.syncAnimations();
      };
      window.untilState=(label,ok,max=5000)=>{
        for(let i=0;i<max;i++){
          if(ok())return;
          rec.tick();
          if (i%12===0) rec.syncAnimations();
        }
        throw Error('未到 '+label+' '+[g.state,w.currentCheckpoint,w.t,p.lives,w.bossE?.hp,g.world.restLabel]);
      };
      const key='inksky.nine.v1.normal';
      window.status9=()=>({
        state:g.state,index:w.nine?.index,seed:w.nine?.seed,route:w.nine?.route,stamp:w.nine?.marks,
        lives:p.lives,bombs:p.bombs,power:p.power,autoFire:p.autoFire,high:w.hiScore,score:w.score,
        wave:w.hud(60).nine,records:JSON.parse(localStorage.getItem(key)),
      });
      window.otherScores=()=>Object.fromEntries(['journey','hiscore','race'].map(k=>[k,localStorage.getItem('inksky.'+k+'.v1.normal')]));
      localStorage.setItem('inksky.journey.v1.normal', JSON.stringify({next:1,saved:[3,0,0],start:w.captureStageStart()}));
      localStorage.setItem('inksky.hiscore.v1.normal','1200');
      localStorage.setItem('inksky.race.v1.normal',JSON.stringify({last:{groups:Array(20).fill(3),score:5010,lit:60}}));
      localStorage.setItem(key,JSON.stringify({last:{seed:1745,marks:[true,false],score:15700}}));
      rec.advance=n=>{frames(n);return true;};
      frames(55);
    });
    const status=()=>page.evaluate(()=>status9());
    const others=()=>page.evaluate(()=>otherScores());
    const intact=await others();
    const step=n=>page.evaluate(n=>frames(n),n);
    const tap=async sel=>{if(mobile)await page.tap(sel);else await page.click(sel);await step(18);};
    const key=async code=>{
      await page.keyboard.down(code); await step(2);
      await page.keyboard.up(code); await step(16);
    };
    const shot=async id=>{
      if(!out) return;
      await page.evaluate(async()=>{await document.fonts.ready;await recorder.capture(0);});
      await page.screenshot({path:out+'/'+view.width+'-'+id+'.png'});
    };
    const live='.scr.on:not([aria-hidden]) ';
    async function sizes(name) {
      if(!mobile)return;
      for(const [width,height] of [[320,568],[568,320],[844,390],[768,1024]]){
        await page.setViewport({...view,width,height});
        await step(3);
        const bounds = await page.evaluate(({name,live,panel})=>{
          const box=s=>document.querySelector(s).getBoundingClientRect();
          const target=name==='title'?box(live+'.title-menu .mi:last-child'):box(panel+' nav');
          const bottom=name==='title'?box(live+'.hint').top:innerHeight;
          return [Math.floor(target.left),Math.ceil(target.right),Math.floor(target.top),Math.ceil(target.bottom),Math.floor(bottom)];
        },{name,live,panel});
        assert.ok(bounds[0]>=0 && bounds[1]<=width && bounds[2]>0 && bounds[3]<=bounds[4],name+' '+width+' 越界 '+bounds);
        if(out)await page.screenshot({path:out+'/'+width+'-'+name+'.png'});
      }
      await page.setViewport(view);
      await step(3);
    }
    await sizes('title');
    const open=async()=> {
      const selector=live+'.title-menu .mi:nth-last-child(2)';
      assert.equal(await page.$eval(selector,el=>el.textContent.trim()),'九阵试锋');
      if(mobile) await tap(selector);
      else {await key('ArrowUp');await key('ArrowUp');await key('Enter');}
      assert.equal(await page.$eval(panel+' input',s=>s.value),'1745');
    };
    await shot('00-title');
    const prior=await status();
    await open();
    assert.equal(await page.$$eval(panel+' .won',x=>x.length),1);
    assert.match(await page.$eval(panel+' aside',el=>el.textContent),/上回/);
    await shot('01-menu');
    await sizes('arrange');
    const layout=()=>page.$$eval(panel+' .nine-route div',rows=>rows.map(row=>row.textContent));
    const first=await layout();
    const edit = async value => {
      await page.focus(panel+' input');
      await page.$eval(panel+' input',el=>el.select());
      await page.keyboard.type(value);
      await step(2);
    };
    await edit('0000');
    assert.equal(await page.$$eval(panel+' .won',x=>x.length),0,'其他阵号不应继承得印');
    assert.notDeepEqual(await layout(),first);
    await key('Escape');
    assert.deepEqual(await layout(),first);
    const book=panel+' .study-link';
    const pair=i=>panel+' [data-pair="'+i+'"]';
    const movePair=()=>page.$eval(panel+' .pair-result',el=>el.innerText);
    if(mobile) await tap(book); else {await key('ArrowLeft'); await key('Enter');}
    assert.equal(await page.$$eval(panel+' [data-pair]',cells=>cells.length),9);
    assert.match(await movePair(),/1745/);
    if(mobile)await tap(pair(4));else{await key('ArrowDown');await key('ArrowRight');}
    assert.equal(await page.$eval(pair(4),el=>el.getAttribute('aria-pressed')),'true');
    const pairNames=()=>page.$$eval(panel+' .pair-art b',rows=>rows.map(el=>el.textContent));
    assert.deepEqual(await pairNames(),['三环开道','青伞翻浪']);
    const previous=await movePair();
    await shot('01-study');
    await sizes('study');
    if(mobile) await tap(action(2));else{await key('Enter');await key('ArrowRight');await key('Enter');}
    assert.deepEqual(await pairNames(),['三环开道','青伞翻浪']);
    assert.notEqual(await movePair(),previous);
    if(mobile) await tap(action(3));else await key('Escape');
    assert.deepEqual(await layout(),first,'看过招谱后应回到原阵');
    assert.equal(await page.$eval(panel+' input',s=>s.value),'1745');
    if(!mobile)await key('ArrowRight');
    if(mobile)await tap(action(2));else{await key('ArrowRight');await key('Enter');}
    const next=await layout();
    assert.ok(next.length===3 && next.every((v,i)=>v!==first[i]),'换阵需改变每一域的阵容');
    if(mobile)await tap(action(3));else await key('Escape');
    await open();
    if(mobile)await tap(action(1));else {await edit('1745');await key('Enter');}
    // 开局要等第一首曲子下完，录制时钟管不到网络，按真实时间等。
    for(let i=0;i<150 && (await status()).state==='title';i++)await new Promise(done=>setTimeout(done,100));
    await step(84);
    if (out) await page.evaluate(()=>__game.render());
    await step(10);
    const start=await status();
    assert.equal(start.state,'playing');assert.equal(start.seed,1745);
    assert.equal(start.wave.wave,1);assert.ok(start.wave.quota>0);
    assert.equal(start.power,3);assert.equal(start.bombs,2);
    await shot('02-squad');
    await key('Escape');
    assert.equal((await status()).state,'paused');
    const retry=live+'[data-action="retry-practice"]';
    assert.equal(await page.$eval(retry,b=>b.textContent.trim()),'同阵重开');
    await tap(retry);
    assert.equal((await status()).state,'paused','重开前要再确认一次');
    assert.equal(await page.$eval(retry,b=>b.textContent.trim()),'再按一次确认');
    await tap(retry);
    assert.deepEqual((await status()).route,start.route);
    await page.evaluate(()=>{__game.world.player.lives=-1;frames(25);});
    const loss=await status();
    assert.equal(loss.state,'results');assert.equal(loss.records.last.seed,1745);
    assert.equal(loss.records.last.marks.length,0);
    assert.match(await page.$eval(panel+' aside',el=>el.textContent),/比上回少 1 印/);
    await shot('03-defeat');
    await tap(action(1));
    assert.deepEqual((await status()).route,start.route);
    // 以下仅固定受击与伤害，不代替真人难度。每域第一阵刚达标、第二阵只差一架。
    for(let zone=0;zone<3;zone++){
      const entry=await page.evaluate(zone=>{
        const g=__game, w=g.world, n=w.nine, p=w.player;
        p.autoFire=false;p.invuln=300;
        untilState('阵主',()=>{
          if(n.index===zone*3+2) return w.bossE && !w.bossE.invulnerable;
          for(const e of w.liveEnemies()){
            if(n.defeated>=n.quota-(n.index%3===1?1:0))break;
            if(w.targetable(e)&&!e.parent&&e.data.contentRole==='normal')w.damage(e,9999,e.x,e.y,true,'ink');
          }
          return false;
        });
        const enemy=w.bossE;
        g.render();
        recorder.syncAnimations();
        untilState('蓄力',()=>zone===1 ? enemy.children.some(c=>!c.dead && c.frame===1) : !!enemy.data.charging);
        g.render();
        recorder.syncAnimations();
        frames(8);
        return {name:enemy.def.sprite,active:w.hud(60).boss,marks:n.marks.slice(-2)};
      },zone);
      assert.deepEqual(entry.marks,[true,false]);
      assert.equal(entry.name,['guard_lion','guard_koi','guard_sun'][zone]);
      assert.ok(entry.active?.timer>0);
      assert.equal(entry.active.timerKind,'offer');
      await shot('04-guard-'+zone);
      const readout=await page.evaluate(()=>{
        const opacity=s=>Number(getComputedStyle(document.querySelector(s)).opacity);
        return [opacity('.host.l'),opacity('.boss'),document.querySelector('.boss-target').textContent];
      });
      assert.ok(readout[0]>.9 && readout[1]>.9 && readout[2].length>0, '阵主提示未显示 '+readout);
      await step([71,93,145][zone]);
      await shot('05-guard-'+zone);
      await page.evaluate(zone=>{
        const g=__game,w=g.world,b=w.bossE;
        if(zone!==1)w.damage(b,9999,b.x,b.y,true,'ink');
        untilState('过阵',()=>g.state===(zone===2?'results':'growth'),2300);
        frames(33);
      },zone);
      const s=await status();
      assert.equal(s.stamp.length,3*(zone+1));
      assert.equal(s.stamp.at(-1),zone!==1);
      assert.equal(s.high,prior.high);
      if(zone<2){
        await shot('06-choice-'+zone);
        assert.ok(s.power>=(zone===0?4:6));
        const growth=live+'.rest-panel ';
        const text=await page.$eval(growth+'h1',el=>el.textContent);
        assert.equal(text,zone?'研习新招':'醒狮传招');
        const last=growth+'.choice-card:nth-child(3)';
        if (!zone) {
          assert.match(await page.$eval(last,el=>el.textContent),/双狮戏珠.*换色/);
          await tap(last);
          assert.ok(await page.evaluate(()=>__game.world.progression.has('nine-brocade')));
        } else {
          assert.doesNotMatch(await page.$eval(last,el=>el.textContent),/照水分身/);
          await tap(growth+'.choice-card');
        }
        assert.equal((await status()).state,'playing');
      }
    }
    await shot('07-result');
    await sizes('completed');
    const end=await status();
    assert.equal(end.state,'results');
    assert.match(await page.$eval(panel+' aside',el=>el.textContent),/第2阵.*双炮还差 1 架/);
    assert.equal(end.records.best.score,end.score);
    assert.deepEqual(end.records.best.marks,[true,false,true,true,false,false,true,false,true]);
    assert.equal(await page.$$eval(panel+' .won',x=>x.length),5);
    assert.deepEqual(await others(),intact);
    await tap(action(2));
    const shuffled=await status();
    assert.notEqual(shuffled.seed,1745);
    assert.ok(shuffled.route.every((leg,i)=>leg.waves[1][0]!==start.route[i].waves[1][0]),'换阵再战应让三位阵主全部换招');
    await page.evaluate(()=>{const w=__game.world;w.player.lives=-1;frames(18);});
    const lost=await status();
    assert.deepEqual(lost.records.best,end.records.best);
    assert.deepEqual(lost.records.last.marks,[]);
    assert.doesNotMatch(await page.$eval(panel+' aside',el=>el.textContent),/与上回|比上回/);
    await tap(book);
    await tap(pair(8));
    const trialSeed=await page.$eval(action(1),el=>Number(el.textContent.slice(-4)));
    await tap(action(1));
    const trial=await status();
    assert.equal(trial.seed,trialSeed);
    assert.deepEqual(trial.route.slice(0,2).map(leg=>leg.waves[1][1]),['铜铃','蛛网']);
    assert.equal(await page.evaluate(()=>__game.world.progression.talents.size),0,'从招谱开阵不能提前授招');
    await page.evaluate(()=>{__game.onQuitToTitle();frames(30);});
    assert.equal((await status()).state,'title');
    assert.deepEqual(await others(),intact);
    const check=await page.evaluate(()=>{
      const g=__game, w=g.world;
      w.ranked=false;g.onNineStart(1506);frames(60);
      w.player.lives=-1;frames(30);
      const records=status9().records;
      g.onQuitToTitle();g.onStart();frames(5);
      return {records,mode:w.nine?.seed,gl:g.r.gl.getError(),stage:w.stageIndex};
    });
    assert.deepEqual(check.records,lost.records);
    assert.equal(check.mode,undefined);assert.equal(check.stage,1);assert.equal(check.gl,0);
    // 钟舟提前被击破、击落数尚未达标。检查键盘走笔和触屏手画都能收令。
    const pos=await page.evaluate(()=>{
      const g=__game, w=g.world;
      g.onQuitToTitle();g.onNineStart(9999);
      w.player.autoFire=false;w.player.invuln=100;
      untilState('钟舟入场',()=>w.nine.index===1 && w.enemies.some(e=>e.def.sprite==='e_bellboat' && !e.dead && e.y>135));
      const a=w.enemies.find(e=>e.def.sprite==='e_bellboat' && !e.dead);
      w.damage(a,9999,a.x,a.y,true,'purple');
      frames(14);
      const o=w.nine.order,{x,y,w:width,h:height}=g.r.playCss;
      return {o,x,y,width,height};
    });
    assert.ok(pos.o);
    await shot('08-order');
    if(mobile){
      const cdp=await page.createCDPSession();
      const finger=(type,...pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts});
      const circle=k=>({x:Math.round(pos.x+(pos.o.x+pos.o.r*Math.sin(k*Math.PI/6))*pos.width/900),
        y:Math.round(pos.y+(pos.o.y-pos.o.r*Math.cos(k*Math.PI/6))*pos.height/1200),id:1});
      await finger('touchStart',circle(0));
      for(let i=1;i<=12;i++){await finger('touchMove',circle(i));await step(2);}
      await shot('09-order-release');
      await finger('touchEnd');
      await cdp.detach();
    }else{
      await page.keyboard.down('KeyC');await step(61);
      assert.ok(await page.evaluate(()=>__game.world.brush.tracing));
      await shot('09-order-release');
      await page.keyboard.up('KeyC');
    }
    await step(8);
    const won=await status();
    assert.ok(won.stamp[1] && won.wave.defeated<won.wave.quota && won.wave.countered,'未收令 '+JSON.stringify(won.wave));
    await shot('10-order-success');
    if(!mobile)await padLessons(page);
    // 圈令与手柄定向检查关掉了自动射击。按本页入场时的设置恢复，再试正常的一局。
    await page.evaluate(auto=>{
      __game.onQuitToTitle();
      __game.world.ranked=true;
      __game.world.player.autoFire=auto;
      frames(30);
    },prior.autoFire);
    await page.evaluate(playNine,1745);
    const match=await page.evaluate(()=>{
      const r=window.recorder;
      for(let i=0;i<1000;i++)if(r.advance(12))break;
      r.syncAnimations();
      return r.stats();
    });
    assert.equal(match.contact,3,JSON.stringify(match));
    const entry=(await status()).records.study[0];
    assert.equal(entry.seed,1745);
    assert.match(await page.$eval(panel+' aside',el=>el.textContent),entry.gold?/招谱描金/:/新招入谱/);
    await shot('11-award');
    await tap(book);
    assert.equal(await page.$eval(pair(0)+' i',el=>el.textContent),entry.gold?'金':'印');
    await shot('12-practice');
    await tap(action(3));
    await tap(action(3));
    assert.equal((await status()).state,'title');
    assert.deepEqual(await others(),intact);
    assert.deepEqual(errors,[]);
    console.log(view.width,'九阵试锋',end.records.best);
    await page.close();
  }
  await touchLessons(browser,url,out);
}finally{await browser.close();}

// 手柄路径走浏览器连接、十字键选牌和扳机收笔。长按 Y 经过冷却也不能第二次出招。
async function padLessons(page){
  const result=await page.evaluate(()=>{
    const g=__game, w=g.world, p=w.player;
    const pad={connected:true,axes:[0,0],buttons:Array.from({length:17},()=>({value:0}))};
    const hold=(button,n,axis=0)=>{
      pad.axes[0]=axis;pad.buttons[button].value=.95;frames(n);
      pad.axes[0]=pad.buttons[button].value=0;frames(8);
    };
    Object.defineProperty(navigator,'getGamepads',{value:()=>[pad],configurable:true});
    try{
      g.onQuitToTitle();g.onNineStart(1745);frames(3);
      const actions=[];
      p.invuln=180;
      for(const zone of [0,1]){
        untilState('手柄传招',()=>{
          if(g.state==='growth')return true;
          if(w.bossPhaseLimit && w.bossE && w.targetable(w.bossE))
            w.damage(w.bossE,9999,w.bossE.x,w.bossE.y,true,'ink');
          return false;
        });
        frames(33);hold(15,2);hold(15,2);hold(0,2);
        untilState('阵主传招后入场',()=>g.state==='playing' && w.nine.index===3+zone*3 && p.entering<=0,240);
        if(!zone)hold(3,210);
        else hold(7,23,1);
        actions.push(w.progression.passiveHud().map(a=>[a.id,a.triggers]));
      }
      return actions;
    }finally{delete navigator.getGamepads;}
  });
  assert.deepEqual(result,[[['nine-brocade',1]],[['nine-brocade',1],['nine-twin',1]]]);
  console.log('手柄十字键与确认键选招、Y 换色、RT 收笔通过');
}

// 定帧脚本不执行 main 的触屏布局切换。这里沿用浏览器原始帧循环，实点选牌、换色和收笔。
async function touchLessons(browser,url,out) {
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  if(url.startsWith('file:'))await page.setOfflineMode(true);
  await page.setViewport({width:390,height:844,hasTouch:true,isMobile:true});
  await page.goto(url,{timeout:60000});
  await page.waitForFunction(()=>window.__game?.state==='title',{timeout:90000});
  const save=async name=>{if(out)await page.screenshot({path:out+'/390-live-'+name+'.png'});};
  const live='.scr.on:not([aria-hidden]) ';
  const deck='.touch-deck:not([hidden]) ';
  const see=selector=>page.waitForSelector(selector,{visible:true,timeout:12000});
  const tap=async selector=>{await see(selector);await page.tap(selector);};
  await page.evaluate(()=>localStorage.setItem('inksky.nine.v1.normal',JSON.stringify({last:{seed:1745,marks:[],score:0}})));
  await tap(live+'.title-menu .mi:nth-last-child(2)');
  await tap(action(1));
  await see(deck+'[data-touch="weapon"]');
  await page.waitForFunction(()=>__game.state==='playing' && __game.world.nine?.seed===1745);
  await save('start');
  for (const [zone,id] of ['nine-brocade','nine-twin'].entries()){
    // 只固定前两场阵主的胜负，加快抵达选牌页。招式仍须靠手指触发。
    await page.evaluate(()=>{
      const g=__game,w=g.world;
      w.player.invuln=100;
      for(let i=0;i<3000 && g.state==='playing';i++){
        if(w.bossPhaseLimit && w.bossE && w.targetable(w.bossE))w.damage(w.bossE,9999,w.bossE.x,w.bossE.y,true,'ink');
        g.input.poll();
        g.update(1/60);
      }
      if(g.state!=='growth')throw Error('未到传招页 '+g.state);
    });
    const third=live+'.choice-card:nth-child(3)';
    await see(third);
    await page.evaluate(sel=>Promise.all(document.querySelector(sel).getAnimations().map(a=>a.finished)),third);
    const card=await page.$eval(third,el=>{
      const box=el.getBoundingClientRect();
      return {text:el.innerText,bottom:box.bottom,height:innerHeight,over:el.scrollWidth-el.clientWidth};
    });
    assert.ok(card.bottom<=card.height && card.over<=1,'传招卡片越界 '+JSON.stringify(card));
    assert.ok(card.text.includes(zone?'照水分身':'双狮戏珠'));
    await save('card-'+zone);
    await tap(third);
    await page.waitForFunction(({zone,id})=>__game.state==='playing' && __game.world.nine.index===3+zone*3
      && __game.world.progression.has(id),{timeout:12000},{zone,id});
    await see(deck+'[data-touch="weapon"]');
    if(!zone){
      await page.waitForFunction(()=>document.querySelector('[data-touch="weapon"] small').textContent==='双狮戏珠');
      await tap(deck+'[data-touch="weapon"]');
    }else{
      await page.waitForFunction(()=>document.querySelector('.ink').dataset.koi==='鲤');
      const area=await page.evaluate(()=>{const {x,y,w,h}=__game.r.playCss;return {x,y,w,h};});
      const at=t=>({x:Math.round(area.x+area.w*(.09+t*.34)),y:Math.round(area.y+area.h*(.56-t*.21)),id:1});
      const cdp=await page.createCDPSession();
      const finger=(type,...pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts});
      await finger('touchStart',at(0));
      await finger('touchMove',at(.5));
      await finger('touchMove',at(1));
      await page.waitForFunction(()=>__game.world.brush.active && __game.world.brush.hasStroke,{timeout:4000});
      assert.equal(await page.evaluate(id=>__game.world.progression.timesUsed(id),id),0);
      await save('aim');
      await finger('touchEnd');
      await cdp.detach();
    }
    await page.waitForFunction(id=>__game.world.progression.timesUsed(id)===1,{timeout:8000},id);
    await save('cast-'+zone);
  }
  await tap(deck+'[data-touch="pause"]');
  await tap(live+'[data-action="retry-practice"]');
  await tap(live+'[data-action="retry-practice"]');
  await see(deck+'[data-touch="weapon"]');
  assert.deepEqual(await page.evaluate(()=>[__game.world.nine.seed,__game.world.progression.talents.size]),[1745,0]);
  assert.deepEqual(errors,[]);
  console.log('触屏换色借招、实画鲤影、同阵重开清除所学通过');
  await page.close();
}
