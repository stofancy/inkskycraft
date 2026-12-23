// 定帧检查沿用游戏的演武入口和录制时钟。帧号从指定遭遇、首领阶段或成功施放的第一帧开始。
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';
import { recordingBrowser, prepareRecording } from '../record-game.mjs';
import { root } from './environment.mjs';

async function points() {
  globalThis.WebGL2RenderingContext = {};
  globalThis.matchMedia = () => ({matches:false});
  const {module:{TEST_CHECKPOINTS}} = await runnerImport('/src/stages/checkpoints.ts',{root,configFile:false});
  return TEST_CHECKPOINTS;
}
export async function listScenes() {
  for (const [chapter,items] of Object.entries(await points())) {
    const waves = [];
    for (const p of items) {
      if (p.alias) continue;
      const name = chapter + ':' + p.id;
      if (p.id.match(/^[EW]\d+$/)) waves.push(name);
      else console.log((name + (p.phases ? ':1~' + p.phases : '')).padEnd(18),p.label);
    }
    if (waves.length) console.log('  遭遇',waves.join(' '));
  }
}

// 在浏览器内执行，预演与手动选关使用相同的阶段脚本和键位。
function enter({chapter,point,bossPhase,cast}) {
  const g = window.__game, w = g.world, rec = window.recorder;
  const checkpoint = point.id;
  g.onTestStart({chapter,checkpoint,bossPhase,brushPower:1,bombLevel:5,
    companions:[],passives:[],fullBombs:false,fullInk:false,god:false});
  // 演武直接从遭遇取帧。只移除退场标题的副本，不能多走几帧来躲过转场。
  for (const old of document.querySelectorAll('.scr.on[aria-hidden="true"]')) old.remove();
  if (document.querySelector('.scr.on')) throw Error('演武仍被菜单遮挡');
  const tick = () => { rec.tick(); rec.syncAnimations(); };
  const ready = () => {
    if (checkpoint === 'start') return true;
    if (w.seekingCheckpoint || w.currentCheckpoint !== checkpoint) return false;
    if (checkpoint === 'RAID') return !!w.bridge;
    return !point.phases || (w.bossE?.data.phase === bossPhase && w.bossPhaseLimit > 0);
  };
  for (let i=0;i<900 && g.state==='playing' && !ready();i++) tick();
  if (!ready() || g.state !== 'playing' || g.testRun?.bossPhase !== bossPhase)
    throw Error('未进入指定演武，当前 ' + [g.state,w.currentCheckpoint,w.bossE?.data.phase].join(' '));
  if (cast !== 'none') {
    const digit = 'Digit' + (['red','blue','purple'].indexOf(cast)+1);
    rec.key(digit,true); tick(); rec.key(digit,false); tick();
    rec.key('KeyX',true); tick(); rec.key('KeyX',false);
    if (w.mantra.cast?.color !== cast) throw Error('此刻未能施放 ' + cast + '，检查该演武是否允许泼墨');
  }
  rec.advance = stride => { for (let i=0;i<stride;i++) tick(); };
  rec.stats = () => ({});
  return {ticks:rec.frame,state:g.state,phase:w.bossE?.data.phase,checkpoint:w.currentCheckpoint,track:rec.track};
}

async function capture(stride) {
  const g = window.__game, w = g.world, rec = window.recorder;
  await rec.capture(stride);
  if (g.r.gl.isContextLost() || g.r.gl.getError()) throw Error('画面绘制出错');
  return {state:g.state,seconds:w.t,checkpoint:w.currentCheckpoint,phase:w.bossE?.data.phase,
    background:g.r.bgId,panoramaReady:g.r.panoramaReady,
    boss:w.bossE?.def.sprite,hp:w.bossE?.hp,cast:w.mantra.cast?.color,lives:w.player.lives,
    x:w.player.x,y:w.player.y,score:w.score,rescued:w.rescued,area:g.r.playCss};
}

async function run(url,dir,name,framesParam,sizeParam,cast) {
  const [n,checkpoint,phase='1'] = name.split(':');
  const chapter = Number(n), bossPhase = Number(phase);
  const point = (await points())[chapter]?.find(p=>p.id===checkpoint);
  if (!point || bossPhase > (point.phases ?? 1)) throw Error('没有此演武或阶段 ' + name + '，用 npm run lab -- scenes 查看');
  const frames = [...new Set(framesParam.split(',').map(Number))].sort((a,b)=>a-b);
  const seed = 1745;
  const report = {name,point,cast,seed,fps:60,views:[]};
  const browser = await recordingBrowser();
  try {
    for (const size of new Set(sizeParam.split(','))) {
      const [width,height] = size.split('x').map(Number);
      const page = await browser.newPage();
      const view = {size,frames:[]};
      report.views.push(view);
      try {
        view.errors = await prepareRecording(page,url,{width,height,hasTouch:width<700},{seed});
        view.start = await page.evaluate(enter,{chapter,point,bossPhase,cast});
        let previous = 0;
        for (const frame of frames) {
          const state = await page.evaluate(capture,frame-previous);
          const file = size + '-' + String(frame).padStart(4,'0') + '.png';
          await page.screenshot({path:join(dir,file)});
          view.frames.push({frame,file,...state});
          console.log(file,state.state,state.checkpoint,state.phase ?? '',state.cast ?? '');
          previous = frame;
        }
        assert.deepEqual(view.errors,[]);
      } finally { await page.close(); }
    }
  } finally {
    await browser.close();
    await writeFile(join(dir,'scene.json'),JSON.stringify(report,null,2)+'\n');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run(...process.argv.slice(2));
