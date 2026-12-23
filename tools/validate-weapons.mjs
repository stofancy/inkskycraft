// 用真实战车碰撞遮罩定距射击。运行 node tools/validate-weapons.mjs [预览地址]。
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(new URL('?stage=1&diff=normal', process.argv[2] ?? 'http://127.0.0.1:5173/').href);
  await page.waitForFunction(() => window.__game?.state === 'playing', { timeout: 60000 });
  const result = await page.evaluate(async () => {
    const last = new Promise(resolve => requestAnimationFrame(resolve));
    window.requestAnimationFrame = () => 0;
    await last;
    const { world: w, input } = window.__game, p = w.player;
    let shooting = true, focus = true;
    input.down = key => (focus && key === 'focus') || (shooting && key === 'shoot');
    function setup(weapon, power, talents) {
      w.newGame();
      w.resetStage();
      w.companions.setTestSelection([]);
      for (const id of talents) w.progression.talents.set(id, 1);
      p.setWeapon(weapon, false);
      p.power = power;
      p.autoFire = false;
      p.y = 1000;
      input.axisX = input.axisY = 0;
      shooting = focus = true;
    }
    const tank = (distance, x = 450) => w.spawn({ sprite: 'e_chariot', hp: 2000, armor: .9, noCollide: true }, x, p.y - distance);
    function step(frames) {
      for (let f = 0; f < frames; f++) w.tick(1 / 60);
    }
    function damage(target, frames) {
      const before = target.hp;
      step(frames);
      return before - target.hp;
    }

    // 近身与雷弧射程内的远处，分别检查基础、首张卡和进阶。保留弹道飞行时间。
    const runs = [];
    for (const [weapon, route] of Object.entries({ red: ['R1', 'R4'], blue: ['B1', 'B4'], purple: ['T1', 'T4'] })) {
      for (const distance of [300, 650]) for (let cards = 0; cards <= 2; cards++) {
        const output = [];
        for (let power = 1; power <= 8; power++) {
          setup(weapon, power, route.slice(0, cards));
          output.push(damage(tank(distance), 120));
        }
        runs.push({ weapon, distance, cards, output });
      }
    }

    // 轻点横移后持续按住集中，分别取回正后、锁定后、换靶后的等长伤害。
    setup('blue', 3, ['B1']);
    const far = tank(650);
    input.axisX = 1;
    step(1);
    const tilt = p.beamTilt;
    input.axisX = 0;
    step(20);
    const straight = p.beamTilt, base = damage(far, 8);
    step(36);
    const locked = damage(far, 8), near = tank(300), switched = damage(near, 8);
    w.remove(far);
    w.remove(near);
    step(24);
    const next = tank(500), resumed = damage(next, 8);
    w.remove(next);
    step(42);
    const lastTarget = tank(500), expired = damage(lastTarget, 8);
    step(42);
    focus = false;
    step(1);
    focus = true;
    const released = damage(lastTarget, 8);
    setup('blue', 3, []);
    tank(650);
    step(46);
    const ordinary = damage(tank(300), 8);
    const beam = { tilt, straight, base, locked, switched, resumed, expired, released, ordinary };

    // 700 超出墨鸢自主搜索距离，但仍在首雷射程内。分别验证自动落标与主动连招。
    setup('purple', 1, []);
    w.companions.setTestSelection(null);
    const unmarked = damage(tank(700), 125);
    function markedHit(combo) {
      setup(combo ? 'blue' : 'purple', 1, ['T1']);
      w.companions.setTestSelection(null);
      const enemy = tank(700);
      if (combo) {
        const { pressed, weaponPick } = input;
        input.pressed = key => key === 'focus';
        input.weaponPick = () => 'purple';
        step(1);
        input.pressed = pressed;
        input.weaponPick = weaponPick;
      }
      step(1);
      const before = w.progression.passiveHud()[0].triggers;
      step(combo ? 1 : 124);
      const triggers = w.progression.passiveHud()[0].triggers;
      const marked = w.companions.isMarked(enemy);
      p.setWeapon('red', false);
      return { before, triggers, marked, cleared: !p.thunderLock, damage: enemy.maxHp - enemy.hp };
    }
    const marks = { unmarked, auto: markedHit(false), combo: markedHit(true) };

    // 只打一轮，区分火羽和连锁附伤，照常走实际扣血逻辑。
    const hits = [], original = w.damage.bind(w);
    w.damage = (target, amount, x, y, quiet, source) => {
      hits.push({ amount, source, x, y });
      original(target, amount, x, y, quiet, source);
    };
    function volley(source) {
      hits.length = 0;
      step(1);
      shooting = false;
      step(24);
      return hits.filter(h => h.source === source).map(h => h.amount);
    }
    setup('red', 1, ['R1']);
    tank(300);
    const feathers = volley('red');
    setup('purple', 1, ['T1', 'T4']);
    tank(300);
    tank(510, 230);
    tank(710, 570);
    const chain = volley('neutral');

    // 从实际送绘的主干、光带和羽光读取端点，避免只测内部标志位。
    function draw() {
      const rays = [], tips = [], crests = [], arcs = [], gun = p.gun('gun');
      const r = Object.create(w.r);
      r.ribbonMid = Object.create(w.r.ribbonMid);
      r.impact = Object.create(w.r.impact);
      r.thunder = Object.create(w.r.thunder);
      r.ribbonMid.line = (ax, ay, bx, by) => {
        // 光带和光芯从枪口发出。沿途的短水纹和紫电分枝独立检查，不当作第三条主光束。
        if (Math.min(ay, by) >= gun.y - 100) return;
        if ((ax===gun.x && ay===gun.y) || (bx===gun.x && by===gun.y)) rays.push(ay < by ? [ax, ay] : [bx, by]);
        else if (p.weapon==='blue') crests.push([ax,ay,bx,by]);
      };
      r.impact.feather = (_, y, angle, size, color) => {
        if (color === 'blue' && y < gun.y) tips.push(y - size * Math.cos(angle));
      };
      let trunk;
      r.thunder.path = (pts, widths, _a, _t, branch) => {
        if (pts.length !== widths.length * 2) throw Error('紫电使用了上条路径的尾点');
        if (!branch) {
          trunk = Array.from(pts);
          arcs.push([pts[0], pts[1], ...pts.slice(-2)]);
        } else if (!trunk?.some((x, i) => !(i % 2) && Math.abs(x - pts[0]) < 1e-6 && Math.abs(trunk[i + 1] - pts[1]) < 1e-6)) {
          throw Error('紫电支线脱离主干');
        }
      };
      p.draw(r, w.real);
      return { rays, tips, crests, arcs };
    }
    // 战车中心尚未入射程。铜雀横向拉宽时，横宽也不应算入纵向锁定距离。
    setup('purple', 1, []);
    const small = tank(780), probes = [];
    const boss = w.spawn({ sprite: 'boss-sparrow-body', hp: 2000, noCollide: true,
      boss: { name: '铜雀', phases: 1 } }, 450, p.y - 975);
    boss.scaleX = 1.6;
    const segment = w.hitSegment.bind(w);
    w.hitSegment = (e, ...args) => {
      if (e === small && args[0] === p.gun('gun').x && args[1] === p.gun('gun').y) probes.push(args.slice(0, 4));
      return segment(e, ...args);
    };
    step(1);
    const miss = small.maxHp - small.hp + boss.maxHp - boss.hp, fan = draw().arcs;
    w.hitSegment = segment;
    w.remove(small);
    boss.scaleX = 1;
    boss.y = p.y - 860;
    const contact = damage(boss, 30), arc = draw().arcs[0], impact = hits.at(-1);
    const thunder = { miss, probes, fan, contact, arc, impact };

    // 斜扫时照住前车，光芯与羽光应停在第二辆的盾前。盾消后立刻穿透至第三辆。
    setup('blue', 3, ['B1']);
    tank(230);
    const shield = tank(450, 515), behind = tank(650, 550);
    shield.invulnerable = true;
    step(42);
    input.axisX = 1;
    step(1);
    input.axisX = 0;
    const stop = hits.at(-1), blocked = draw(), untouched = behind.hp === behind.maxHp;
    shield.invulnerable = false;
    const through = damage(behind, 1), open = draw();
    p.setWeapon('purple');
    step(1);
    const changed = draw();
    // 一轮八矢。首轮只分两矢给刚露面的小队，余矢牵制两翼。
    const checkHoming = (age, flank, squad = false) => {
      setup('blue', 1, []);
      p.missile = 4;
      const center = tank(580);
      center.age = age;
      if (squad) center.data.contentRole = 'normal';
      const wings = flank ? [tank(630, 155), tank(630, 745)] : [];
      for (const e of wings) e.age = 1;
      step(10);
      const shots = p.shots.filter(s => s.kind === 1);
      return [shots.length, ...[center, ...wings].map(e => shots.filter(s => s.target === e).length)];
    };
    const locks = { fresh: checkHoming(0, false), open: checkHoming(1, false), wing: checkHoming(0, true),
      entry:checkHoming(0,true,true), visible:checkHoming(.6,false,true), formed:checkHoming(1.4,false,true) };
    // 装配分镜只有当前帧的实体部分命中。按实际遮罩格心采样，缩翼后空出来的位置应该穿过。
    setup('red',1,[]);
    const joints={};
    for (const name of ['swallow','sealbee','inksnail','shieldkite','bellboat','bridgebreaker']) {
      const e=w.spawn({sprite:'e_'+name,hp:500},450,300);
      const {frames,mask,maskW,w:width,h:height}=e.info;
      let changes=0,blocked=0;
      for(let cell=0;cell<mask.length;cell++){
        const x=450-width/2+(cell%maskW)*4+2, y=300-height/2+Math.floor(cell/maskW)*4+2;
        let hits=0;
        for(let i=0;i<frames.length;i++){
          e.frame=i;
          const solid=w.hitMask(e,x,y,0);
          if(solid!==!!frames[i].mask[cell])throw Error(name+' 错用其他帧的轮廓');
          if(solid)hits++;
        }
        if(mask[cell]!==Number(hits>0))throw Error(name+' 粗筛缺帧');
        if(hits && hits<frames.length) {
          changes++;
          if(w.hitShape(e,x,y,0))blocked++;
        }
      }
      joints[name]=[changes,blocked];
      w.remove(e);
    }
    // 升级仍作用于三色。连吃两次保持单条反馈，再拿墨矢不会挤在机心上。
    const gains=[];
    for (const [color,power,cards] of [['red',1,[]],['red',6,['R1']],['purple',1,[]],['blue',2,[]]]) {
      setup(color,power,cards);
      p.x=26; p.y=1140; p.entering=0;
      for (const kind of ['p','weapon','missile']) {
        w.items.spawn(kind,p.x,p.y).age=1.8;
        step(2);
      }
      gains.push([p.power,p.missile,p.powerGain(),p.weapon]);
    }
    return { runs, beam, marks, feathers, chain, thunder, locks, joints, gains,
      shield: { stop, blocked, untouched, through, open, changed } };
  });

  const { runs, beam, marks, feathers, chain } = result;
  assert.deepEqual(result.gains,[
    [3,1,'3级 · 火羽分5路','red'],[8,1,'满级 · 火羽分22路','red'],
    [3,1,'3级 · 雷连2敌','purple'],[4,1,'4级 · 光束加宽','blue'],
  ]);
  for(const name of ['swallow','sealbee','shieldkite','bridgebreaker']){
    const [changed,blocked]=result.joints[name];
    assert.ok(changed>3 && changed>blocked,name+' 收起部件后还在挡弹 '+[changed,blocked]);
  }
  for (const [index, { weapon, distance, cards, output }] of runs.entries()) {
    const label = `${weapon} 距离 ${distance}，${cards} 卡`;
    for (const [i, value] of output.entries()) {
      const level = `${label}，${i + 1} 级`;
      assert.ok(value > 0, `${level}中线打空`);
      if (i) assert.ok(value + 1e-6 >= output[i - 1], `${level}升级伤害下降 ${output}`);
      if (cards) assert.ok(value + 1e-6 >= runs[index - 1].output[i], `${level}选卡后伤害下降`);
    }
  }
  assert.ok(beam.tilt > 0 && beam.straight === 0 && beam.base > 0, '停移后光束未回正命中');
  assert.ok(Math.abs(beam.locked / beam.base - 1.2) < .001, '持续照射应增伤两成');
  for (const value of [beam.switched, beam.resumed]) {
    assert.ok(Math.abs(value - beam.locked) < .001, '偏转光束换靶或短暂扫空后应保持蓄力');
  }
  for (const value of [beam.expired, beam.released, beam.ordinary]) {
    assert.ok(Math.abs(value - beam.base) < .001, '扫空超时、松开集中或未选偏转光束时应重新聚焦');
  }
  for (const hit of [marks.auto, marks.combo]) {
    assert.ok(hit.marked && hit.cleared, '首雷远敌应被墨鸢标记，换色后不得继续锁定');
    assert.ok(hit.before === 0 && hit.triggers === 1, '标记本身不应抢占落雷重击冷却');
  }
  assert.ok(marks.auto.damage > marks.unmarked + 30 && marks.combo.damage > 30, '首雷击中标记应追加重击');
  assert.equal(feathers.length, 6);
  assert.deepEqual(feathers.map(n => n > feathers[0]), [false, false, true, false, false, false], '同轮仅第三羽会心');
  assert.equal(chain.length, 3);
  assert.ok(chain[0] > 0 && chain[1] > chain[0] && chain[2] > chain[0], '连锁后两跳应强于首击');
  const { thunder, shield } = result;
  assert.equal(thunder.miss, 0, '射程外的战车和横向展翼的铜雀不应受到伤害');
  assert.equal(thunder.fan.length, 3);
  assert.deepEqual(thunder.fan, thunder.probes, '短雷的绘制和命中线不一致');
  assert.ok(thunder.contact > 0, '铜雀的机首进入射程后未被锁定');
  assert.deepEqual(thunder.arc.slice(-2), [thunder.impact.x, thunder.impact.y], '锁定落点应与命中点一致');
  assert.ok(shield.untouched && shield.through > 0, '护盾开启时挡住伤害，解除后恢复贯穿');
  assert.ok(shield.blocked.rays.length >= 2 && shield.blocked.tips.length && shield.stop.y > 500);
  for (const [x, y] of shield.blocked.rays) {
    assert.ok(Math.hypot(x - shield.stop.x, y - shield.stop.y) < 1e-5, '斜射光带应止于护盾命中点');
  }
  assert.ok(shield.blocked.tips.every(y => y >= shield.stop.y), '羽光穿盾');
  assert.ok(shield.blocked.crests.length && shield.blocked.crests.every(([,ay,,by])=>Math.min(ay,by)>=shield.stop.y),'水纹越过盾面');
  assert.ok(shield.open.rays.length && shield.open.rays.every(([, y]) => y < 0), '解锁后光束仍被截断');
  assert.ok(!shield.changed.rays.length && shield.changed.arcs.length, '换紫电首帧仍残留青束或缺少雷弧');
  assert.deepEqual(result.locks.fresh, [8, 2]);
  assert.deepEqual(result.locks.open, [8, 8]);
  assert.deepEqual(result.locks.wing, [8, 2, 3, 3]);
  assert.deepEqual(result.locks.entry, [8, 0, 4, 4]);
  assert.deepEqual(result.locks.visible, [8, 1]);
  assert.deepEqual(result.locks.formed, [8, 8]);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ samples: runs.length * 8, beam, marks, feathers, chain,
    locks: result.locks, contourDamage: thunder.contact, beamStop: shield.stop.y, through: shield.through }));
} finally {
  await browser.close();
}
