// 铜雀同一机位，先试运笔，再依次试三种集中。末镜回主线，横斩两座炮台。
// node tools/record-brush.mjs 输出目录 [预览 URL] [--dry | --keyframes]
import assert from 'node:assert/strict';
import { record } from './record-game.mjs';

const result = await record(() => {
  const g = window.__game, w = g.world, rec = window.recorder, p = w.player;
  const { key, time, marks } = rec;
  const scenes = ['brush', 'red', 'blue', 'purple', 'towers'];
  const cards = { red:['R1','R4'], blue:['B1','B4'], purple:['T1','T4'] };
  const shots = [];
  let index = 0, frame = -1, wall = false, contact = false;
  const trace = [
    [8,118,739],[13,186,671],[17,284,618],[21,396,606],[25,535,638],[29,655,636],
    [33,729,604],[38,753,553],[42,721,506],[46,660,485],[52,569,492],
  ];
  function start(scene) {
    const opening = scene === 'towers';
    rec.preroll(() => {
      g.toTitle();
      g.applySettings({ ...g.settings, quality:'high', renderScale:1, autoFire:opening });
      if (opening) g.onStart();
      else g.onTestStart({ chapter:1, checkpoint:'SPARROW', bossPhase:1,
        weapon:scene === 'brush' ? 'red' : scene, power:8, missile:4, brushPower:5, bombLevel:1,
        companions:[], passives:cards[scene] ?? [], god:false, fullInk:false, fullBombs:false });
    }, opening ? 72 : 900, opening ? undefined : () => w.fightingBoss);
    if (!opening && !w.fightingBoss) throw Error('未进入铜雀开屏');
    if (scene === 'brush') rec.preroll(() => {}, 55);
    contact = false;
    frame = 0;
    marks.push([time(), scene]);
  }
  function brush() {
    const t = performance.now();
    if (frame === 8 && !w.brush.pointerDown(1,118,739,t)) throw Error('未能起笔');
    if (frame > 8 && frame <= 52) {
      const i = trace.findIndex(pt => pt[0] >= frame);
      const [f,x,y] = trace[i-1], [to,u,v] = trace[i];
      const k = (frame-f)/(to-f);
      w.brush.pointerMove(1,x+(u-x)*k,y+(v-y)*k,false,t);
    }
    if (frame === 70) {
      w.brush.pointerMove(1,569,492,true,t);
      wall = w.riposte.hasWalls;
      marks.push([time(), 'wall']);
    }
  }
  function aim() {
    if (frame === 0 || frame === 34) key('ArrowUp', frame === 0);
    if (frame === 34 || frame === 44) key('ArrowLeft', frame === 34);
    if (frame === 44 || frame === 114) key('KeyZ', frame === 44);
    if (frame === 45 || frame === 108) key('ShiftLeft', frame === 45);
    if (frame === 98 || frame === 108) key('ArrowRight', frame === 98);
    if (frame === 108 || frame === 114) key('ArrowLeft', frame === 108);
  }
  rec.advance = stride => {
    const scene = scenes[index];
    if (frame < 0) start(scene);
    const end = scene === 'brush' ? 144 : scene === 'towers' ? 162 : 126;
    const stop = Math.min(end, frame + stride);
    for (; frame < stop; frame++) {
      if (scene === 'brush') brush();
      else if (scene === 'towers') {
        if (frame === 26 || frame === 76) key('KeyC', frame === 26);
        if (frame === 35 || frame === 76) key('ArrowRight', frame === 35);
        if (frame === 76) marks.push([time(), 'cut']);
      } else aim();
      rec.tick();
      if (!p.alive || p.lives !== p.startLives || p.deathbombT) throw Error('镜中受击 ' + [scene,frame]);
      if (cards[scene] && !contact && p.focus && w.lastWeaponTarget) {
        marks.push([time(), 'hit', p.weapon]);
        contact = true;
        shots.push(p.weapon);
      }
    }
    if (frame === end) { frame = -1; index++; }
    return index === scenes.length;
  };
  rec.stats = () => ({ wall, shots, power:p.power, lives:p.lives });
});
assert.ok(result.wall, '停笔后要能成墙');
assert.deepEqual(result.shots, ['red','blue','purple']);
assert.equal(result.power, 2, '斩断双炮并收回火力');
assert.equal(result.lives, 3);
