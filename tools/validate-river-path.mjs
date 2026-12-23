// 演武真实飞行过分水口。验证两岸选路、中路、不选直接重开和额外掉落。
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const [url='http://127.0.0.1:5173/',out] = process.argv.slice(2);
if (out) mkdirSync(out,{recursive:true});
const b = await puppeteer.launch({executablePath:process.env.CHROME_PATH ?? '/usr/bin/google-chrome',pipe:true,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
try {
  const p = await b.newPage(), errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.setViewport({width:1280,height:960});
  await p.goto(url);
  await p.waitForFunction(()=>window.__game?.state==='title',{timeout:60000});
  await p.evaluate(async()=>{
    const raf=requestAnimationFrame.bind(window);
    window.requestAnimationFrame=()=>0;
    await new Promise(r=>raf(r));
    const g=__game,w=g.world;
    const key=(code,pressed)=>dispatchEvent(new KeyboardEvent(pressed?'keydown':'keyup',{code}));
    let frame, side, route, shots, leaders, seen, lanes, arrivals, picked, armed;
    const drop=w.drop.bind(w);
    let prizes;
    w.drop=(kind,...args)=>{ if(kind==='medal')prizes++; return drop(kind,...args); };
    window.enter=(diff,dir,id,noFire)=>{
      g.toTitle();
      w.setDifficulty(diff);
      g.onTestStart({chapter:2,checkpoint:id,passives:[],companions:[],god:true});
      w.player.autoFire=!noFire;
      side=dir; frame=prizes=leaders=0; armed=false; picked=undefined;
      route=undefined; seen=new Set(); lanes=new Set(); arrivals={}; shots=[];
    };
    window.step=async(n,render)=>{
      for (let i=0;i<n && frame<1500 && w.currentCheckpoint!=='PAGODA';i++,frame++) {
        if(side && [62,94].includes(frame))key(side>0?'ArrowRight':'ArrowLeft',frame===62);
        g.input.poll();g.update(1/60);
        const id=w.currentCheckpoint;
        if(id && !(id in arrivals))arrivals[id]=frame;
        for(const e of w.enemies) {
          if(e.dead)continue;
          if(e.data.passage)route=e.data.passage;
          if(!e.data.riverPath || seen.has(e)) continue;
          seen.add(e);
          if(e.data.riverPath!=='mouth') {
            lanes.add(Math.sign(e.x-450));
            if(e.data.cue==='bounty')leaders++;
          }
        }
        if(route?.picked && !picked)picked=frame;
        if(id!=='W43' && w.bulletCount()>0 && shots.length===0) shots.push(frame);
        if(id==='W45'&&route?.path==='bounty'&&!armed&&frame-arrivals[id]>=45) {
          armed=true;
          key('KeyX',true);
        } else if (armed) key('KeyX',false);
      }
      if(render) {g.render(); await new Promise(r=>raf(r));}
      return {picked,frame,arrivals,n:seen.size,path:route?.path??'open',lanes:[...lanes],shots,leaders,prizes,
        id:w.currentCheckpoint,gl:g.r.gl.getError(),saved:w.rescued};
    };
  });
  for (const diff of ['normal','hard','easy']) {
    for (const [path,dir,id] of [['bounty',1,'W43'],['shelter',-1,'W43'],['open',0,'W43'],['open',0,'W45']]) {
      await p.evaluate((...a)=>enter(...a),diff,dir,id,path!=='bounty');
      if (out && diff==='normal' && id==='W43') {
        for(const n of [2,48,34,23,72,45,42,54,38,40]){
          const {frame}=await p.evaluate(n=>step(n,true),n);
          await p.screenshot({path:out+'/'+path+frame+'.jpg',quality:92});
        }
      }
      const r=await p.evaluate(()=>step(1500,false));
      console.log(diff,id,JSON.stringify(r));
      assert.equal(r.id,'PAGODA');assert.equal(r.saved,0);assert.equal(r.gl,0);
      assert.equal(r.path,path);
      if (dir) assert.ok(r.arrivals.W45 - r.picked <= 70, '选路后首领迟迟没入场');
      assert.equal(r.leaders,path==='bounty'?2:0);
      if (path==='shelter') assert.deepEqual(r.lanes,[1]);
      else assert.equal(r.lanes.length,2);
      if (diff==='normal') assert.equal(r.n,id==='W45'?13:23);
      if (path==='bounty') assert.ok(r.prizes>=3);
      else assert.ok(r.shots.length);
    }
  }
  assert.deepEqual(errors,[]);
} finally {await b.close();}
