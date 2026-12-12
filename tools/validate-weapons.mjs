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
    let shooting = true;
    input.down = key => key === 'focus' || (shooting && key === 'shoot');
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
      shooting = true;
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
    const locked = damage(far, 8), switched = damage(tank(300), 8);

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
    const chain = volley('ink');

    // 从实际送绘的主干、光带和羽光读取端点，避免只测内部标志位。
    function draw() {
      const rays = [], tips = [], arcs = [], gun = p.gun('gun');
      const r = Object.create(w.r);
      r.ribbonMid = Object.create(w.r.ribbonMid);
      r.impact = Object.create(w.r.impact);
      r.thunder = Object.create(w.r.thunder);
      r.ribbonMid.line = (ax, ay, bx, by) => {
        if (Math.min(ay, by) < gun.y - 100) rays.push(ay < by ? [ax, ay] : [bx, by]);
      };
      r.impact.feather = (_, y, angle, size, color) => {
        if (color === 'blue' && y < gun.y) tips.push(y - size * Math.cos(angle));
      };
      r.thunder.path = (pts, _w, _a, _t, branch) => {
        if (!branch) arcs.push([pts[0], pts[1], ...pts.slice(-2)]);
      };
      p.draw(r, w.real);
      return { rays, tips, arcs };
    }
    // 战车中心尚未入射程。铜雀横向拉宽时，横宽也不应算入纵向锁定距离。
    setup('purple', 1, []);
    const small = tank(780), probes = [];
    const boss = w.spawn({ sprite: 'b_sparrow_body', hp: 2000, noCollide: true,
      boss: { name: '铜雀', phases: 1 } }, 450, p.y - 940);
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
    boss.y = p.y - 825;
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
    return { runs, beam: { tilt, straight, base, locked, switched }, feathers, chain, thunder,
      shield: { stop, blocked, untouched, through, open, changed } };
  });

  const { runs, beam, feathers, chain } = result;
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
  assert.ok(Math.abs(beam.switched - beam.base) < .001, '换靶应重新聚焦');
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
  assert.ok(shield.open.rays.length && shield.open.rays.every(([, y]) => y < 0), '解锁后光束仍被截断');
  assert.ok(!shield.changed.rays.length && shield.changed.arcs.length, '换紫电首帧仍残留青束或缺少雷弧');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ samples: runs.length * 8, beam, feathers, chain,
    contourDamage: thunder.contact, beamStop: shield.stop.y, through: shield.through }));
} finally {
  await browser.close();
}
