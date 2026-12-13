// 反制和闭环用真实键盘输入。三幕通跑使用无敌、自动射击、模拟移动和指针拖画，禁用自动解题。
// 仅使用独立临时Chrome，不更改用户浏览器或主工作区。
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
// CLI: node tools/validate-expansion.mjs [服务URL] [额外URL参数: diff=normal&weapon=purple&power=8]
export async function runValidation(extra = '', base = 'http://127.0.0.1:5180/', out = '.shots/expansion') {
 const url = new URL(base);
 const defaults = { god:'1', autofire:'1', bot:'1', power:'8', weapon:'purple', diff:'normal' };
 for (const [key,value] of Object.entries(defaults)) if (!url.searchParams.has(key)) url.searchParams.set(key,value);
 for (const [key,value] of new URLSearchParams(extra)) url.searchParams.set(key,value);
 const parameters = Object.fromEntries(url.searchParams);
 if (!['easy','normal','hard'].includes(parameters.diff)) throw new Error(`不支持难度 ${parameters.diff}`);
 if (!['red','blue','purple'].includes(parameters.weapon)) throw new Error(`不支持武器 ${parameters.weapon}`);
 if (!/^[1-8]$/.test(parameters.power)) throw new Error(`power 必须为1至8，收到 ${parameters.power}`);
 for (const key of ['god','autofire','bot']) if (parameters[key] !== '1') throw new Error(`完整自动验收要求 ${key}=1；不覆盖手工/有损通关参数`);
 for (const key of ['stage','skip']) if (url.searchParams.has(key)) throw new Error(`完整三关验收不支持 ${key} 参数`);
 const quantity = { easy:.65, normal:1, hard:1.25 }[parameters.diff];
 const expectedBodies = {easy:[114,147,81],normal:[170,222,119],hard:[219,280,149]}[parameters.diff];
 const expectedTypes = [18,12,15];
 const expectedRescues = [3,4,5];
 const expectedPhases = [{SERPENT:4,SPARROW:6},{PAGODA:3,MIRAGE:6},{LEIGONG:2,KUN:4,PENG:3}];
 const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
   headless:true,pipe:true,protocolTimeout:600000,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader',
   '--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required','--no-first-run']});
mkdirSync(out,{recursive:true});
const errors=[], report={url:url.href,parameters,bundle:[],expected:{bodies:expectedBodies,types:expectedTypes,milestones:4,shops:[2,4],rescues:expectedRescues,phases:expectedPhases},input:[],stages:[],errors};
try {
 const page=await browser.newPage();await page.setViewport({width:1152,height:960});
 // 调试服务器上的并行编辑不能在关卡中途触发整页刷新。
 await page.setRequestInterception(true);
 page.on('request',req=>new URL(req.url()).pathname.endsWith('/@vite/client')
   ? req.respond({contentType:'text/javascript',body:'export {};'}) : req.continue());
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
 page.on('console',m=>{if(m.type()==='error'||/CONTEXT_LOST|INVALID_OPERATION|INVALID_FRAMEBUFFER|上下文丢失/.test(m.text()))errors.push(m.text());});
 await page.goto('about:blank');await new Promise(r=>setTimeout(r,1500));
 await page.goto(url.href,{waitUntil:'load'});
 report.bundle=await page.evaluate(()=>[...document.scripts].map(s=>s.src).filter(Boolean));
 await page.waitForFunction('window.__game?.state === "title"',{timeout:60000});
 report.runtime=await page.evaluate(()=>({difficulty:window.__game.world.diffId,quantity:window.__game.world.diff.quantity,enemyCount:window.__game.world.diff.enemyCount}));
 if(report.runtime.difficulty!==parameters.diff || report.runtime.quantity!==quantity || report.runtime.enemyCount!==quantity) throw new Error(`构建难度与验收参数不匹配 ${JSON.stringify(report.runtime)}`);
 await new Promise(r=>setTimeout(r,3500));
 await page.screenshot({path:resolve(out,'title.png')});
 // 停下主循环，键盘事件仅由下面的固定步长轮询读取。
 await page.evaluate(async()=>{
   const frame=new Promise(resolve=>requestAnimationFrame(resolve));
   window.requestAnimationFrame=()=>0;
   await frame;
   window.__game.state='paused';
 });
 report.bundle=await page.evaluate(()=>[...document.scripts].map(s=>s.src).filter(Boolean));
 // 隔离反制：实际键盘按下，确认爆发反制不会扣炸弹库存。
 for(const [action,key] of [['bomb','x'],['focus','Shift']]) {
  await page.evaluate(action=>{
   const g=window.__game,w=g.world;g.state='paused';w.resetStage();w.player.reset(false);w.player.entering=0;w.player.bombs=3;w.debugAuto=false;
   window.__qteResult=null;w.root.run((function*(){window.__qteResult=yield* w.challenge({action,title:'验收反制',hint:'新按应对',duration:2.4});})());w.tick(1/60);
  },action);
  await page.keyboard.down(key);
  const r=await page.evaluate(()=>{const g=window.__game,w=g.world;g.input.poll();w.tick(1/60);return {result:window.__qteResult,bombs:w.player.bombs,bombT:w.player.bombT,brush:w.brush.active};});
  await page.keyboard.up(key);await page.evaluate(()=>window.__game.input.poll());
  if(r.result!==true||r.bombs!==3||r.bombT!==0)throw new Error(`反制库存/新按失败 ${action} ${JSON.stringify(r)}`);
  report.input.push({action,...r});
 }
 const failed=await page.evaluate(()=>{const g=window.__game,w=g.world;w.resetStage();w.debugAuto=false;let result=null;w.root.run((function*(){result=yield* w.challenge({action:'focus',title:'失败恢复',hint:'不按',duration:.3});})());for(let i=0;i<30;i++){g.input.poll();w.tick(1/60);}return{result,state:w.challengeState,ink:w.player.ink};});
 if(failed.result!==false||failed.state!==null||failed.ink<.5)throw new Error('反制失败恢复未完成');report.input.push({action:'timeout',...failed});
 // 按住 C，模拟方向输入绕靶一圈。执笔期间战机留在起点。
 await page.evaluate(()=>{const g=window.__game,w=g.world;w.resetStage();w.player.entering=0;w.player.ink=1;w.player.x=520;w.player.y=620;w.spawn({sprite:'e_arraydisc',hp:45,noCollide:true},450,620,e=>{e.data.contentRole='prop';});w.tick(1/60);});
 await page.keyboard.down('c');
 const drawing=await page.evaluate(()=>{
   const g=window.__game,w=g.world,p=w.player;
   const x=p.x,y=p.y;
   g.input.poll();
   for(let i=0;i<40;i++){
     const a=(i+.5)/40*Math.PI*2;
     g.input.axisX=-Math.sin(a);g.input.axisY=Math.cos(a);
     w.tick(1/60);
   }
   if(p.x!==x || p.y!==y)throw new Error('执笔方向误移战机');
   return{started:w.brush.active,points:w.brush.pts.length};
 });
 await page.keyboard.up('c');
 const sealed=await page.evaluate(()=>{const g=window.__game,w=g.world;g.input.poll();w.tick(1/60);return{enemies:w.enemies.filter(e=>!e.dead).length,sealed:w.brush.sealed,level:w.progression.brushLevel};});
 if(!drawing.started||sealed.enemies!==0||sealed.sealed<1)throw new Error(`真实闭环失败 ${JSON.stringify({drawing,sealed})}`);report.input.push({action:'brush',...drawing,...sealed});
 await page.evaluate(()=>{const g=window.__game;g.toTitle();g.onStart();g.world.debugAuto=false;});
 for(let stage=1;stage<=3;stage++) {
  const r=await page.evaluate(async()=>{
   const g=window.__game,w=g.world,start=performance.now();
   const events=[], phases={}, nodes=new Set(), guided=new Set();
   const mark=(cue,action,detail={})=>{
     if(guided.has(cue))return;
     guided.add(cue);
     events.push({action,checkpoint:w.currentCheckpoint,t:w.t,...detail});
   };
   let startLoadout=null,frames=0,lastCircle=-1,laidWall=false,bridgeRipostes=0;
   let pursuit;
   const stroke=points=>{
     if(!w.brush.pointerDown(1,...points[0]))return false;
     for(let i=1;i<points.length;i++)w.brush.pointerMove(1,...points[i],i===points.length-1);
     return true;
   };
   const ring=(x,y,r)=>stroke(Array.from({length:33},(_,i)=>[x+r*Math.cos(i*Math.PI/16),y+r*Math.sin(i*Math.PI/16)]));
   const steer=(x,y)=>{
     const dx=x-w.player.x,dy=y-w.player.y,d=Math.max(7,Math.hypot(dx,dy));
     g.input.axisX=dx/d;g.input.axisY=dy/d;
   };
   while(g.state==='playing'&&performance.now()-start<480000&&frames<90000){
    for(let k=0;k<128&&g.state==='playing';k++){
     g.input.poll();
     const scene=w.trial, raid=w.bridge, boss=w.bossE;
     if(boss){
       const seen=phases[w.currentCheckpoint]??=[];
       if(!seen.includes(boss.data.phase))seen.push(boss.data.phase);
     }
     if(scene){
       if(scene.kind!=='boss')throw new Error('正常开局仍进入强制练笔 '+scene.kind);
       if(scene.resolved<0 && scene.elapsed>1.1 && ring(scene.x,scene.y,130)){
         events.push({title:scene.title,action:scene.kind,t:w.t});
       }
     }else if(raid){
       if(raid.plan.assisted)throw new Error('吞桥兽战依赖伙伴代画');
       if(raid.plan.resolved<0 && raid.time>.8 && stroke([[235,760],[665,760]])){
         if(raid.plan.resolved<0)throw new Error('连起两盏灯后未铺桥');
         events.push({action:'bridge',t:w.t});
       }
       // 第一波扇形弹到来前先留一道横墨，再追踪威胁桥工的火球。
       if(!laidWall && raid.time>2)laidWall=stroke([[130,480],[770,480]]);
       const track=raid.attack?.track;
       const ball=track && w.bullets.list.find(b=>!b.dead && b.update===track);
       if(ball && ball.age>.25 && stroke([[ball.x-70,ball.y],[ball.x+70,ball.y]])){
         events.push({action:'intercept',t:w.t});
       }
       bridgeRipostes=w.riposte.count;
     }else{
       const cue=w.enemies.find(e=>!e.dead && e.data.cue && e.data.cue!=='castOff');
       if(cue?.data.cue==='tide'){
         steer(cue.x,cue.y+155);
       }else if(cue?.data.cue==='rope'){
         const x=(cue.x+cue.data.boatX)/2;
         if(stroke([[x,cue.y-85],[x,cue.y+85]]))mark(cue,'rope');
       }else if(cue?.data.cue==='ferry'){
         steer(240,850);
         if(cue.data.progress>.9)mark(cue,'ferry',{side:cue.data.side});
       }else if(cue?.data.cue==='riverSeal'){
         if(ring(cue.x,cue.y,100))mark(cue,'riverSeal');
       }else if(cue?.data.cue==='pursuit'){
         const {chasers,boarding}=cue.data;
         if(!pursuit){
           const startDistance=Math.hypot(w.player.x-cue.x,w.player.y-cue.y);
           if(startDistance<=135)throw new Error('灯舟出场已覆盖战机，自动清网会直接获救');
           pursuit={boat:cue,rescued:w.rescued,startDistance};
         }
         const live=chasers.find(n=>!n.dead);
         if(boarding){
           if(chasers.length!==2 || live)throw new Error('追兵尚未击破就进入了接应');
           steer(cue.x,cue.y);
         }else if(live){
           steer(live.x,850);
           if(w.t-lastCircle>.25 && ring(live.x,live.y,72))lastCircle=w.t;
         }
       }else if(cue?.data.cue==='lightning'){
         const {storm,lines,step,weakWeapon}=cue.data;
         if(weakWeapon==='red'){
           const retreat=storm==='link'?450:cue.x+(cue.x<450?150:-150);
           if(lines.some(x=>Math.abs(x-retreat)<=26))throw new Error('撤离点仍在雷线内');
           steer(retreat,900);
           mark(cue,'lightning',{storm,step});
         }else if(storm==='link'){
           steer(450,900);
           stroke([[250,560],[650,560]]);
         }else if(storm==='seal'){
           ring(cue.x,cue.y,100);
         }else steer(cue.x,900);
       }else if(boss?.data.offer){
         // 三垣不会被自动射击选中。圈取右侧压阵印，核验随行实体。
         if(boss.data.firstNode==null){
           const sign=boss.children.find(n=>!n.dead && n.data.sign===2 && n.data.bodyPhase==='revoke');
           if(sign && w.t-lastCircle>.65 && ring(sign.x,sign.y,105))lastCircle=w.t;
         }else{
           const ally=w.enemies.find(e=>!e.dead && e.data.skySeal!=null);
           if(boss.data.firstNode!==2 || ally?.data.skySeal!==2)throw new Error('所取压阵印未随行');
           mark(boss,'sign');
         }
       }else if(boss){
         // 逐个接近亮起的阵眼，靠射击或闭环实际击破。全程不写入玩家位置或敌人血量。
         const node=w.enemies.find(e=>!e.dead && e.data.bodyPhase==='ally' && e.data.weakLabel);
         const part=node ?? w.enemies.find(e=>e.data.contentRole==='part' && e.data.weakLabel && w.targetable(e));
         if(node)nodes.add(node);
         const target=part ?? boss;
         steer(target.x,part?target.y+235:850);
         if(part && w.targetable(part) && part.y>60 && w.t-lastCircle>.65 && ring(part.x,part.y,58))lastCircle=w.t;
       }
     }
     g.update(1/60);if(frames===0)startLoadout={difficulty:w.diffId,power:w.player.power,weapon:w.player.weapon};frames++;
     // 提前靠船时，清网、接应和离岸可能在同一个逻辑帧完成。用起航前的船位核对接应。
     if(pursuit && w.rescued!==pursuit.rescued){
       const {boat,rescued,startDistance}=pursuit;
       const {chasers,boarding,savedX,savedY}=boat.data;
       const distance=Math.hypot(w.player.x-savedX,w.player.y-savedY);
       if(w.rescued!==rescued+1 || boat.data.cue!=='castOff' || !boarding || chasers.length!==2 ||
          chasers.some(n=>!n.dead) || !w.player.alive || !(distance<=135))
         throw new Error('未击破两名追兵或未抵达灯舟便记入救援');
       mark(boat,'pursuit',{startDistance,distance});
       pursuit=null;
     }
    }
    if(frames%1024===0 || g.state!=='playing')g.render();await new Promise(r=>setTimeout(r,0));
   }
   return {stage:w.stageIndex,state:g.state,startLoadout,weapon:w.player.weapon,difficulty:w.diffId,t:w.t,frames,wall:(performance.now()-start)/1000,score:w.score,power:w.player.power,missile:w.player.missile,
     bodies:w.contentStats.bodies,types:[...w.contentStats.types],milestones:w.contentStats.milestones,shops:[...w.shop.visits],rescued:w.rescued,bridgeRipostes,
     phases,nodesBroken:[...nodes].filter(n=>n.dead && n.hp<=0).length,challengeSuccess:w.contentStats.successes,challengeFail:w.contentStats.failures,
     events,talents:[...w.progression.talents.keys()],companions:w.companions.team.map(s=>({name:s.name,level:s.level})),
     live:w.enemies.filter(e=>!e.dead).map(e=>({sprite:e.def.sprite,hp:e.hp,label:e.data.weakLabel,phase:e.data.bodyPhase})),challenge:w.challengeState};
  });
  report.stages.push(r);console.log(JSON.stringify({...r,live:r.live.slice(0,6)}));
  if(stage===1 && (r.startLoadout?.power!==Number(parameters.power) || r.startLoadout?.weapon!==parameters.weapon)) throw new Error(`URL初始装备未应用：预期 power=${parameters.power}, weapon=${parameters.weapon}；实际 ${JSON.stringify(r.startLoadout)}`);
  // 固定步进时结算动画没有动画帧，等菜单解锁后用真实确认键展开完整计分。
  if(r.state==='results'){
    await new Promise(resolve=>setTimeout(resolve,300));
    await page.keyboard.down('Enter');
    await page.evaluate(()=>{const g=window.__game;g.input.poll();g.update(1/60);});
    await page.keyboard.up('Enter');
    await page.evaluate(()=>window.__game.input.poll());
    await new Promise(resolve=>setTimeout(resolve,450));
  }
  await page.screenshot({path:resolve(out,`stage${stage}-results.png`)});
  if(r.events.filter(e=>e.action==='boss').length!==1 || r.challengeFail || r.challengeSuccess!==1)throw new Error('首领封印未实际结算');
  if(r.shops.join()!=='2,4' || r.talents.length!==stage*3)throw new Error(`第${stage}幕补给或成长次数有误`);
  if(r.rescued!==expectedRescues[stage-1])throw new Error(`第${stage}幕支援目标未完成`);
  if(stage===1 && (!r.events.some(e=>e.action==='bridge') || !r.bridgeRipostes))throw new Error('未实际搭桥或反弹吞桥兽的攻击');
  if(stage===2){
    const route=r.events.filter(e=>e.checkpoint).map(e=>e.checkpoint+':'+e.action);
    if(route.join()!=='W07:rope,W23:ferry,W39:riverSeal,W55:pursuit,MIRAGE:rope')throw new Error('四舟救援或镜中断缆未完成 '+route);
  }
  if(stage===3){
    const route=r.events.filter(e=>e.action==='lightning' && e.checkpoint.startsWith('W')).map(e=>e.checkpoint+':'+e.storm+e.step);
    if(route.join()!=='W11:single1,W17:fork1,W23:link1,W31:relay1,W31:relay2,W45:seal1')throw new Error('五处引雷或双雷接力未完成 '+route);
    if(!r.events.some(e=>e.action==='sign'))throw new Error('未主动取印');
    if(r.nodesBroken!==3)throw new Error('鹏的三处阵眼未实际击破');
  }
  for(const [name,count] of Object.entries(expectedPhases[stage-1])){
    const seen=r.phases[name];
    if(seen?.length!==count || seen.some((n,i)=>n!==i+1))throw new Error(`${name} 阶段缺失或乱序 ${seen}`);
  }
  if(r.state!=='results'||r.stage!==stage||r.bodies!==expectedBodies[stage-1]||r.types.length!==expectedTypes[stage-1]||r.milestones!==4)throw new Error(`第${stage}关流程/内容未达标`);
  await page.click('.res .rnext.on');
 }
 const end=await page.evaluate(()=>window.__game.state);if(end!=='ending')throw new Error(`终章未到达 ${end}`);
 await page.$eval('.end-art',art=>art.decode());
 await new Promise(resolve=>setTimeout(resolve,1200));
 report.ending=await page.evaluate(()=>({
   title:document.querySelector('.end h1')?.textContent,
   saved:[...document.querySelectorAll('.end-record li')].map(row=>row.querySelectorAll('.lantern.lit').length),
   score:document.querySelector('.end-score b')?.textContent,
 }));
 await page.screenshot({path:resolve(out,'ending.png')});
 if(report.ending.saved.join()!==expectedRescues.join() || report.ending.score!==report.stages[2].score.toLocaleString('en-US'))throw new Error('尾声与三幕救援或总分不一致');
 if(errors.length)throw new Error(errors.join('\n'));
 report.complete=true;console.log('真实反制/闭环、三关内容与终章通过');
} catch (error) {
 report.complete=false; report.failure=error.stack ?? String(error); throw error;
} finally {writeFileSync(resolve(out,'validation.json'),JSON.stringify(report,null,2));await browser.close();}

}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
 await runValidation(process.argv[3] ?? '', process.argv[2] ?? 'http://127.0.0.1:5180/', process.argv[4]);
}
