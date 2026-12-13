// node tools/validate-formations.mjs。真实三幕脚本与武器判定，保留无敌便于记录完整出招。
import assert from 'node:assert/strict';
import { runnerImport } from 'vite';

globalThis.WebGL2RenderingContext = {};
globalThis.matchMedia = () => ({ matches: false });
const entry = 'formationTests';
const { module: { World, STAGES, waves, stage1Checkpoint, waveCheckpoint, ALL_SPRITES, BULLET_SHAPES } } = await runnerImport(entry, {
  configFile: false,
  plugins: [{
    name: entry,
    resolveId: id => id === entry ? entry : null,
    load: id => id === entry ? `
      export { World } from '/src/game/world.ts';
      export { BULLET_SHAPES } from '/src/gl/bullets.ts';
      import { STAGE1_ENCOUNTERS } from '/src/stages/stage1.ts';
      import { STAGE2_ENCOUNTERS } from '/src/stages/stage2.ts';
      import { STAGE3_ENCOUNTERS } from '/src/stages/stage3.ts';
      export const waves = [STAGE1_ENCOUNTERS, STAGE2_ENCOUNTERS, STAGE3_ENCOUNTERS];
      export { STAGES } from '/src/stages/index.ts';
      export { stage1Checkpoint, waveCheckpoint } from '/src/stages/checkpoints.ts';
      export { ALL_SPRITES } from '/src/art/index.ts';
    ` : null,
  }],
});
const sprites = new Map(ALL_SPRITES.map(s => [s.id, s]));
const quiet = new Proxy({}, {get: () => () => {}});
// 保留真实精灵挂点，跳过 GPU 绘制及逐像素掩模。
const renderer = new Proxy({
  atlas: {get: id => ({id, radius: 0, anchors: {}, ...sprites.get(id), frames: [{}], maskR: 0})},
  bgParams: Array.from({length: 4}, () => [0, 0, 0, 0]), post: {shake: [0, 0], waves: []},
  setQuality() {}, setRenderScale() {}, setBackground() {},
}, {get: (obj, key) => obj[key] ?? quiet});
const input = {device: 'keyboard', axisX: 0, axisY: 0, down: () => false, pressed: () => false, consume: () => false, weaponPick: () => null};

// 游戏会捕获协程异常，验证时必须让它们中止本次检查。
console.error = (...args) => { throw args.find(arg => arg instanceof Error) ?? new Error(args.join(' ')); };

function enter(stage, cp, diff = 'normal', power = 0, x = 450) {
  const w = new World(renderer, quiet, quiet, input);
  w.setDifficulty(diff);
  w.newGame();
  w.resetStage();
  w.stageIndex = stage;
  Object.assign(w.player, { x, y: 1020, entering: 0, invuln: 30, autoFire: !!power, power: power || 1, missile: power ? 2 : 0, ink: 1 });
  w.player.setWeapon('red');
  w.checkpointTarget = cp;
  w.root.run(STAGES[stage - 1].script(w));
  const tick = () => w.tick(1 / 60);
  tick();
  const label = diff + ' ' + stage + ':' + cp;
  assert.equal(w.currentCheckpoint, cp, label);
  function until(test) {
    while (!test() && w.currentCheckpoint === cp && w.t < 8) tick();
    assert(w.currentCheckpoint === cp && test(), label + ' ' + test);
  }
  return { w, tick, until, head: w.liveEnemies()[0] };
}

function cut(w, left, right = left) {
  assert(w.brush.pointerDown(1, left.x - 36, left.y));
  w.brush.pointerMove(1, right.x + 36, right.y, true);
  assert(!w.brush.active);
}

function seal(w, e, radius = 60) {
  assert(w.brush.pointerDown(1, e.x + radius, e.y));
  for (let i = 1; i <= 24; i++) {
    const a = i * Math.PI / 12;
    w.brush.pointerMove(1, e.x + radius * Math.cos(a), e.y + radius * Math.sin(a), i === 24);
  }
}

// 每场独立进入，不把下一场同帧到达的增援计进本场。救船的拦截者及雷柱守卫数量固定。
const budgets = { easy: [114, 147, 81], normal: [170, 222, 119], hard: [219, 280, 149] };
for (const [diff, expected] of Object.entries(budgets)) {
  const totals = waves.map((groups, i) => {
    let total = 0;
    for (const [index, group] of groups.entries()) {
      const cp = (i === 0 ? stage1Checkpoint : waveCheckpoint)(index * 2);
      const { w, tick } = enter(i + 1, cp, diff);
      let bodies = 0;
      for (let frame = 0; frame < 900 && w.currentCheckpoint === cp; frame++) {
        bodies = w.contentStats.bodies;
        tick();
      }
      assert.notEqual(w.currentCheckpoint, cp, diff + ' ' + (i + 1) + ':' + cp + ' 未结束');
      const factor = group.storm || group.mission ? 1 : w.difficulty.enemyCount;
      assert.equal(bodies, Math.round(group.bodies * factor), diff + ' ' + (i + 1) + ':' + cp);
      total += bodies;
    }
    return total;
  });
  assert.deepEqual(totals, expected, diff);
  console.log(diff, '三幕普通本体', totals);
}

// 山道横划拆双炮。夹击阵盘只撤掉被斩的节点，横断整排才能引爆母盘。
{
  const { w, head, until } = enter(1, 'W23');
  until(() => head.children.length === 2 && head.children[0].y > 250);
  cut(w, ...head.children);
  assert(!head.dead && head.data.armorBroken && w.items.list.some(it => it.kind === 'ink'));
}
for (const all of [false, true]) {
  const { w, head, tick, until } = enter(1, 'W35');
  until(() => w.lasers.length === 3);
  const [left, center, right] = head.children;
  cut(w, all ? left : center, all ? right : center);
  tick();
  assert(center.dead && head.dead === all);
  assert.equal(w.lasers.length, all ? 0 : 2);
}

// 墨蜗锁的是蓄力开始时的机位。供墨被截断，已经抛出的珠仍落在原处，墨獭不能续射。
for (const cp of ['E03','W15']) for (const interrupt of [false,true]) {
  const {w,head,tick,until}=enter(1,cp);
  assert.equal(head.def.name,'inksnail');
  until(()=>w.bullets.list.some(b=>b.size===21));
  const pearl=w.bullets.list.find(b=>b.size===21);
  const id=pearl.flightId;
  w.player.x=630;
  until(()=>pearl.age>.4);
  assert.ok(w.liveEnemies().some(e=>e.data.linkTo===head.id),'墨獭没有连上墨蜗');
  if (interrupt) {
    seal(w,head,34); // 紧贴蜗壳，笔迹离开已飞出的墨珠。
    tick();
    assert.ok(head.dead && !pearl.dead,'断墨不应撤销已抛出的珠');
  }
  let shards=0;
  while(w.t<2.2) {
    tick();
    if(w.bullets.list.some(b=>!b.dead && b.size===12))shards++;
  }
  assert.equal(!!shards,!interrupt,cp+' 断线后仍有墨獭射击或未触发');
  assert.ok(pearl.flightId===id && Math.abs(pearl.x-450)<1 && Math.abs(pearl.vx)<1,cp+' 墨珠追着玩家拐弯');
}
{
  const {w,head,until,tick}=enter(1,'W27');
  until(()=>w.bulletCount()>0);
  const flames=[...w.bullets.list];
  assert.equal(head.data.cue,'fox');
  seal(w,head);
  tick();
  assert(head.dead && flames.every(b=>b.dead),'灭灯后飞行中的灯火未清除');
  assert.equal(w.riposte.count,0,'灭灯自动消弹不触发返墨');
}

// 两轮灯火同时在途。截第一排最右的一发，笔锋够不到同排其余弹，也没有斩到灯狐。
{
  const {w,head,until}=enter(1,'W27');
  until(()=>w.bulletCount()>0);
  const first=[...w.bullets.list], row=first[0].counter;
  assert.equal(row?.kind,'fox');
  assert(first.length>1 && first.every(b=>b.counter===row && BULLET_SHAPES[b.shape]==='flame' && b.size===10));
  until(()=>w.bulletCount()>first.length);
  const second=w.bullets.list.slice(first.length);
  assert.equal(second[0].counter?.kind,'fox');
  assert(second[0].counter!==row && second.every(b=>b.counter===second[0].counter));
  const other=w.shoot(720,600,0,0,{shape:'flame',size:10,color:'amber'});
  const target=first.reduce((a,b)=>a.x>b.x?a:b);
  assert(first.every(b=>b===target || target.x-b.x>36+w.progression.brushMods.width+b.radius));
  cut(w,target);
  assert(!head.dead && first.every(b=>b.dead),'截一发须立即熄灭同排灯火');
  assert(!other.dead && second.every(b=>!b.dead),'不可波及异源火焰或灯狐下一轮');
  assert.deepEqual([w.riposte.count,w.riposte.charge,w.riposte.darts.length],[1,1,1],'灯火只返一矢');
}

// 灯河清掉镜鱼和货船，只撤副弹。击落灯船能清掉整队来弹。
for (const cp of ['W33', 'W17', 'W51']) {
  const { w, head, tick, until } = enter(2, cp);
  // 灯船的首发须已飞出笔圈，避免把画笔自身消弹误判成领队效果。
  until(() => w.bulletCount() >= 2 && (cp !== 'W51' || w.bullets.list[0].y > head.y + 120));
  const [main, echo] = w.bullets.list;
  if (cp === 'W33') assert(Math.abs(main.x + echo.x - 900) < .01);
  seal(w, head);
  tick();
  assert(head.dead, cp);
  assert.equal(w.bulletCount(), cp === 'W51' ? 0 : 1, cp);
  if (cp !== 'W51') assert.equal(w.bullets.list[0], main, cp);
}

// 两对镜瓣错开后分别从两岸截击。另测横划双瓣，以及倒影已消失、只剩本弹。
for(const action of ['紫瓣','青瓣','双瓣','单瓣']){
  const {w,head,until}=enter(2,'W33');
  until(()=>w.bulletCount()>=4 && w.bullets.list[0].y>450);
  const [main,echo,...others]=w.bullets.list;
  assert.equal(main.counter?.kind,'mirror');
  assert.equal(main.counter,echo.counter);
  assert.equal(others[0].counter?.kind,'mirror');
  assert(others[0].counter!==main.counter && others[0].counter===others[1].counter);
  if(action==='单瓣')w.bulletToGold(echo);
  if(action==='双瓣')cut(w,main,echo);
  else cut(w,action==='青瓣'?echo:main);
  assert(!head.dead && main.dead && echo.dead && others.every(b=>!b.dead),action+' 只截这一对');
  assert.deepEqual([w.riposte.count,w.riposte.charge],[1,1],action+' 不能重复累积返墨');
  const origins=shots=>shots.map(b=>[b.x,b.y]).sort((a,b)=>a[0]-b[0]);
  assert.deepEqual(origins(w.riposte.darts),origins(action==='单瓣'?[main]:[main,echo]),action+' 按实际在途弹位返矢');
}

// 云垣战鼓带两翼齐射，提前拆鼓则两翼撤离。双炮重舰失去炮架即撤，保留船身。
for (const silence of [false, true]) {
  const { w, head, until } = enter(3, 'W01');
  until(() => head.y >= 190 && w.liveEnemies().some(n => n.data.drum === head));
  if (silence) cut(w, head);
  until(() => w.t > 2);
  assert(silence ? head.dead && !w.bulletCount() : w.bulletCount() >= 3);
}
// 等鼓星锁定旧机位，前飞避开僚机交叉点。侧移三帧让星擦过，留在中线则正撞。
for(const action of ['擦星','正撞','清弹','普通弹']){
  const {w,tick,until}=enter(3,'W01');
  const p=w.player;
  p.invuln=0;
  until(()=>w.bulletCount()>0);
  const star=w.bullets.list.find(b=>b.counter?.kind==='drum');
  assert(star && BULLET_SHAPES[star.shape]==='star' && Math.abs(star.radius-12)<1e-6);
  input.axisY=-1;
  until(()=>p.y<=620);
  input.axisY=0;
  if(action!=='正撞'){
    input.axisX=1;
    for(let i=0;i<3;i++)tick();
    input.axisX=0;
  }
  // 先进入擦弹外圈，此时仍在飞向机心。自动消弹不能提前领羽。
  until(()=>Math.hypot(star.x-p.x,star.y-p.y)<star.radius+p.grazeR);
  assert.equal(w.grazeBurst.feathers,0,action+' 尚未掠过机心');
  if(action==='清弹')w.clearBullets();
  if(action==='普通弹'){
    // 同一对象、同一弹型与弹道，重新出膛时不带战鼓身份。
    const {x,y,angle,speed,size}=star;
    w.bulletToGold(star);
    tick();
    const plain=w.bullets.spawn(x,y,angle,speed,{shape:'star',color:'amber',size});
    assert.equal(plain,star);
    assert.equal(plain.counter,undefined,'弹池复用残留鼓星奖励');
  }
  for(let i=0;i<18 && !p.deathbombT;i++)tick();
  assert.equal(p.deathbombT>0,action==='正撞',action+' 机心碰撞');
  const feathers=action==='擦星'?3:action==='普通弹'?1:0;
  assert.equal(w.graze,feathers?1:0,action+' 擦弹次数');
  assert.equal(w.grazeBurst.feathers,feathers,action+' 金羽数');
}
{
  const { w, head, until } = enter(3, 'W07');
  until(() => w.lasers.length === 2);
  cut(w, ...head.children);
  until(() => !w.lasers.length && head.vy < 0);
  assert(!head.dead);
}

// 红色五级加二级追踪。山道和灯河领队走侧翼，云垣重舰在中线，火力偏离领队仍应看见实弹。
for (const [stage, cp, x] of [[1, 'W35', 450], [2, 'W17', 450], [3, 'W07', 220]]) {
  const { w, until } = enter(stage, cp, 'normal', 5, x);
  until(() => w.lasers.some(beam => beam.t >= beam.o.warn));
  assert(w.player.firing);
}

// 直对重舰时，持续射击可以打断齐射，侧翼射击的验证不能代替这条路径。
{
  const { w, head, until } = enter(3, 'W07', 'normal', 5);
  until(() => w.lasers.length === 2);
  const beams = [...w.lasers];
  until(() => head.dead || head.children.every(n => n.dead));
  assert(beams.every(b => b.t < b.o.warn), '中轴集火未在发射前解除重舰齐射');
}
console.log('三幕领队出招、拆解、同排熄灯、镜瓣返矢、擦星满羽与弹池复用通过。');
