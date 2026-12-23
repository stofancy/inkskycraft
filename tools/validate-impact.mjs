// node tools/validate-impact.mjs。走正式 World.tick、碰撞与决死结算，只隔离显示和声音。
import assert from 'node:assert/strict';
import { build } from 'vite';

const [{ output }] = await build({
  configFile: false, logLevel: 'error', define: {'import.meta.url': JSON.stringify(import.meta.url)},
  build: { write: false, lib: { entry: 'src/game/world.ts', formats: ['es'], fileName: 'world' } },
});
globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({matches:false});
const { World } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));
const quiet = new Proxy({}, {get: () => () => {}});
const particles = () => ({time:0, emitRaw(){}, emit(){}, reset(){}});
const renderer = new Proxy({
  partLow:particles(), partHigh:particles(),
  atlas: {get: id => ({id, frames:[{}], anchors:{}, maskR:0})},
  post: {shake:[0,0], waves:[]},
}, {get: (obj, key) => obj[key] ?? quiet});
const pressed = new Set();
const input = {axisX:0, axisY:0, pressed: key => pressed.has(key), down: () => false, consume: key => pressed.delete(key)};
const w = new World(renderer, quiet, quiet, input);
const p = w.player;
const tick = (frames = 1) => { for (let i = 0; i < frames; i++) w.tick(1/60); };
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

function start(bombs = 0) {
  w.newGame();
  assert.equal(w.lastImpact, undefined);
  w.resetStage();
  input.axisX = input.axisY = p.invuln = 0;
  p.bombs = bombs;
  for (const member of w.companions.team) member.cooldown = 99;
}

function impact(kind) {
  assert.equal(p.alive, false);
  assert.equal(w.lastImpact?.kind, kind);
  const { points } = w.lastImpact;
  assert.ok(points.length >= 1 && points.length <= 17);
  assert.equal(points.at(-1).t, 0);
  assert.ok(points[0].t >= -.800001);
  assert.ok(points.every((q,i) => (!i || q.t > points[i-1].t) && q.pr === p.hitR));
  close(points.at(-1).px, p.x);
  close(points.at(-1).py, p.y);
  return points;
}

// 近处的致命弹最后出膛，周围弹量超过采样容量。整段拐弯和机心移动须来自实际帧。
start();
for (let i = 0; i < 72; i++) w.bullets.spawn(p.x + 300 + i, p.y, 0, 0);
input.axisX = .25;
const path = [];
const curved = w.bullets.spawn(p.x, p.y - 300, Math.PI/2, 240, {
  update(b) {
    b.x = p.x + 20 * Math.sin(2*Math.PI*b.age/1.25);
    path.push([b.x,b.y,p.x,p.y]);
  },
});
for (let i = 0; i < 90 && p.alive; i++) tick();
const flight = impact('bullet');
assert.equal(w.lastImpact.missedRescue, undefined, '无泼墨时只能提示躲避');
assert.ok(flight[0].t <= -.75);
for (const q of flight) {
  assert.deepEqual([q.x,q.y,q.px,q.py], path.at(-1 + Math.round(q.t*60)));
  close(q.r, curved.radius);
}
assert.ok(w.frameNo>0);
w.resetStage();
assert.equal(w.frameNo,0,'跨局拦弹的节拍必须从本幕起点开始');
assert.equal(w.lastImpact, undefined);

// 复用同一枚弹体，上一轮的普通弹不能接到本轮硬弹上。
start();
const old = w.bullets.spawn(p.x + 60, p.y, 0, 0);
tick(40);
w.bullets.clear();
const hard = w.bullets.spawn(p.x, p.y - 48, Math.PI/2, 240, {hard:true});
assert.equal(hard, old);
tick(12);
const reused = impact('hard');
assert.ok(reused.length >= 3 && reused[0].t > -.2);
assert.ok(reused.every(q => q.x === p.x));

// 低帧率下也保留约 20 Hz 的机身轨迹，最后一帧不必恰好是采样帧。
start();
const hull = w.spawn({sprite:'e_hornet',hp:100,radius:10}, p.x, p.y - 135);
hull.vy = 120;
for (let i = 0; i < 35 && p.alive; i++) w.tick(1/30);
const center = impact('body');
assert.ok(center.length >= 16);
for (const q of center) {
  close(q.r, 10*.55);
  close(q.y, hull.y + 120*q.t);
}

// 旋转、镜像和不等比缩放同时生效，撞到的是第二个附加判定圈。
start();
const body = w.spawn({sprite:'e_hornet',hp:100,radius:9,hits:[[80,0,12],[-60,20,16]]}, p.x + 10, p.y - 210);
body.contact = 'jaw';
Object.assign(body, {scaleX:1.5, scaleY:.5, mirror:true, angle:Math.PI/2, vy:120});
for (let i = 0; i < 65 && p.alive; i++) tick();
const wing = impact('body');
assert.equal(w.lastImpact.contact, 'jaw');
assert.ok(wing.length >= 14);
for (const q of wing) {
  close(q.x, body.x - 10);
  close(q.y, body.y + 90 + 120*q.t);
  close(q.r, 16*1.5*.55);
}

// 穿过机心的预警线无伤害。开火后按真实扫角和渐宽的判定半径回放。
start();
const laser = w.laser(p.x - 300, p.y, -.03, {length:540,width:30,sweep:.12,warn:.5});
tick(29);
assert.ok(p.alive && !w.lastImpact);
for (let i = 0; i < 15 && p.alive; i++) tick();
const sweep = impact('laser');
assert.equal(w.lastImpact.contact, undefined);
assert.ok(sweep.some(q => q.warning) && !sweep.at(-1).warning);
assert.ok(sweep.at(-1).r > 0 && sweep.at(-1).r < 30*.6);
for (const q of sweep) {
  close(q.ex, q.x + Math.cos(laser.angle + .12*q.t)*540);
  close(q.ey, q.y + Math.sin(laser.angle + .12*q.t)*540);
  close(q.r, q.warning ? 0 : 30*.6*Math.min(1,(laser.t+q.t-laser.o.warn)/.12));
}

// 决死自救成功与最后一架失手。等待期间没有发布，超时结算在 onGameOver 之前。
start(1);
w.bullets.spawn(p.x, p.y, 0, 0);
tick(6);
assert.ok(p.alive && p.deathbombT > 0 && !w.lastImpact);
pressed.add('bomb');
tick();
assert.ok(p.alive && p.bombs === 0 && p.deathbombT === 0 && !w.lastImpact);

// 复飞后的消耗不能改写失手时的弹量，补给与实际复飞结果一致。
for (const [difficulty,bombs,seconds] of [['easy',1,.6],['hard',5,.4],['normal',3,.5]]) {
  w.setDifficulty(difficulty);
  start(bombs);
  w.bullets.spawn(p.x,p.y,0,0);
  tick(seconds*60);
  assert.ok(p.alive && p.deathbombT>0 && !w.lastImpact);
  tick();
  impact('bullet');
  const snapshot=w.lastImpact.missedRescue;
  assert.deepEqual(snapshot,{bombs,minimum:3,seconds});
  tick(86);
  assert.ok(p.alive);
  assert.equal(p.bombs,Math.max(bombs,snapshot.minimum));
  p.bombs=0;
  assert.equal(snapshot.bombs,bombs);
}
for (const mode of ['race','returnTrip']) {
  start(2);
  w[mode]={};
  w.bullets.spawn(p.x,p.y,0,0);
  tick(31);
  impact('bullet');
  assert.equal(w.lastImpact.missedRescue,undefined);
}

start(1);
p.lives = 0;
let over;
w.onGameOver = () => { over = w.lastImpact; };
const b = w.bullets.spawn(p.x, p.y - 300, Math.PI/2, 240);
for (let i = 0; i < 80 && !p.deathbombT; i++) tick();
assert.ok(p.deathbombT > 0);
tick(29);
assert.ok(p.alive && !w.lastImpact && !over);
tick();
const points = impact('bullet');
assert.equal(over, w.lastImpact);
assert.equal(over.missedRescue,undefined,'最后一架不承诺复飞');
assert.ok(points[0].t <= -.75);
for (const q of points) {
  close(q.x, b.x);
  close(q.y, b.y + 240*q.t);
  close(q.r, b.radius);
}
console.log('失手回看通过。近身弹群、弹池复用、附加圈、激光预警、泼墨自救和最后一架均已覆盖。');

// 特效抽样曾与纸龙的亮鳞、击破掉落共用随机数。粒子密度变化不得把机关换到另一节。
function particleProbe(density) {
  const world = new World(renderer, quiet, quiet, input);
  world.fx.density = density;
  world.fx.explosion(272,340,'m','fire',true);
  const target = world.spawn({sprite:'e_hornet', hp:100},450,320);
  world.damage(target, 7, 448, 315, true, 'red');
  return Array.from({length:10},()=>world.rng.next());
}
assert.deepEqual(particleProbe(1),particleProbe(2),'粒子密度改变了亮鳞候选顺序');

// 三步模拟才提交一帧时，不可等到绘制才让火星、烟雾和受击节流开始计时。
start();
const target = w.spawn({sprite:'e_hornet',hp:100, noCollide:true},380,270);
const contact = [], scorches = [];
renderer.impact = {
  scar(x,y){scorches.push({x,y});},
  hit(x,y,source,age){if (source==='red') contact.push({x,y,age});},
};
tick();
w.damage(target, 2, 380, 260, true, 'red');
tick(3);
w.fx.drawDamage(target,w.t);
close(renderer.partLow.time,w.time);
close(renderer.partHigh.time,w.time);
assert.equal(contact.length,1);
close(contact[0].age,.05);
target.x+=32; target.y-=14;
w.fx.drawDamage(target,w.t);
close(scorches[1].x-scorches[0].x,32);
close(scorches[1].y-scorches[0].y,-14);
assert.deepEqual(contact[1],{x:380,y:260,age:contact[0].age},'已经溅出的火星跟着机体移动');
console.log('不同画质的实战随机数一致，合帧受击时钟通过。');

// 同一束光由合鳞打到开鳞。检验实际送绘、撞击声以及受击幅度，切换当帧不能被连续命中的限频吞掉。
start();
const tones=[], sounds=[];
renderer.ribbonMid={line(...args){ tones.push(args[6]); }};
const steel = w.spawn({sprite:'e_hornet',hp:1000,noCollide:true},280,210);
steel.phaseLock = true;
const armorTest = w.audio;
w.audio = new Proxy({sfx:(name,opts)=>sounds.push([name,opts.take])},{get:(obj,k)=>obj[k]??quiet});
let factor=.31;
steel.data.applyDamage = n => { steel.hp -= factor*n; };
for (const [mult, voice, material] of [[.31,'hit_armor',-1],[1.24,'hit_weak',6],[1,'hit_blue',2]]) {
  factor=mult;
  w.hitSfxT=0;
  const before=steel.hp;
  w.damage(steel,5,280,210,false,'blue');
  close(before-steel.hp,5*mult);
  w.fx.drawDamage(steel,w.t);
  assert.equal(tones.at(-1), material);
  assert.equal(sounds.at(-1)[0],voice);
  if(mult>1)assert.equal(sounds.at(-1)[1],2);
}
assert.deepEqual(tones,[-1,-1,6,-1,6,2]);
steel.hitShake=steel.flash=w.hitSfxT=0;
factor=0;
w.damage(steel,5,280,210,false,'blue');
assert.equal(sounds.length,3);
assert.equal(steel.hitShake+steel.flash,0,'不再扣血的龙节不应重复震动');
factor=1;
steel.hp=1;
tones.length=0;
w.damage(steel,25,280,210,false,'red');
w.fx.drawDamage(steel,w.t);
assert.equal(tones.at(-1),1,'实际扣血受剩余血量影响时，尾刀不应被误读为擦甲');
assert.equal(sounds.at(-1)[0],'hit_red');
// 归零的部件还会在场上一帧。同帧追击只能看见原来的尾刀，不能补一记格挡。
assert.equal(steel.hp,0);
const lastHit=tones.splice(0);
steel.invulnerable=true;
w.damage(steel,5,280,210,false,'red');
w.fx.drawDamage(steel,w.t);
assert.deepEqual(tones,lastHit,'已归零的部件重复产生受击反馈');
assert.equal(sounds.length,4);

// 下一管恢复血量后，护甲才是真实可碰撞的格挡目标。
steel.hp=steel.maxHp;
w.damage(steel,5,280,210,false,'red');
w.fx.drawDamage(steel,w.t);
assert.equal(steel.hp,steel.maxHp);
assert.equal(tones.at(-1),0);
assert.equal(sounds.length,4);
w.audio=armorTest;
console.log('擦甲、露金、普通命中、无效穿透、尾刀和换段格挡反馈通过。');

function scatter(seed, sparkCount) {
  w.newGame(seed);
  w.resetStage();
  return Array.from({length:40},(_,i)=>{
    for(let j=0;j<sparkCount;j++) Math.random();
    const {vx,vy} = w.items.spawn(['gold','medal','p','missile'][i%4],450,400);
    return [vx,vy];
  });
}
assert.deepEqual(scatter(1745,0),scatter(1745,125),'画质或粒子数量改变了掉落方向');
assert.notDeepEqual(scatter(1745,0),scatter(1746,0),'不同局的升级道具飞行序列不应固定');
console.log('同一掉落种子不受渲染随机数影响。');
