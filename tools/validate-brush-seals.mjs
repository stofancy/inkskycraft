// node tools/validate-brush-seals.mjs [预览地址]。逐点走真实画笔，单独推进灼伤与飞行时钟。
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
  const result = await page.evaluate(() => {
    const game = window.__game, w = game.world, p = w.player, brush = w.brush;
    game.update = () => {};
    function setup(...talents) {
      w.newGame();
      w.resetStage();
      p.autoFire = false;
      p.ink = 1;
      p.invuln = 0;
      for (const id of talents) w.progression.talents.set(id, 1);
    }
    function draw(pts) {
      if (!brush.pointerDown(1, ...pts[0])) throw Error('无法起笔');
      for (let i = 1; i < pts.length; i++) brush.pointerMove(1, ...pts[i], i === pts.length - 1);
    }
    const square = x => [[x - 24,126], [x + 24,126], [x + 24,174], [x - 24,174], [x - 24,126]];
    const heavy = x => w.spawn({ sprite: 'e_chariot', hp: 2000, noCollide: true }, x, 150);
    function trace(times) {
      setup('W2');
      w.shop.state.sealCharges = 2;
      const boss = w.spawn({ sprite: 'boss-kun-whole', radius: 180, hp: 1050, armor: .85, noCollide: true }, 450, 150);
      boss.phaseLock = true;
      draw(Array(times).fill(square(450)).flat());
      const hp = boss.hp;
      w.progression.update(.5);
      return { hp, burned: hp - boss.hp, score: w.score, count: brush.sealed, xp: w.progression.brushXP,
        chain: w.chain, pins: w.shop.state.sealCharges, stamps: brush.stamps.length };
    }
    const once = trace(1), retraced = trace(5);
    // 在同一个留圈里反复收甲、露心。首次落印、甲下蓄力和外挂机关不吃持续灼伤的减免。
    function ember(part=false) {
      setup('W2','W4');
      const hull=w.spawn({sprite:'boss-sparrow-body',radius:46,hp:2000,boss:{name:'铜雀',phases:6},noCollide:true},450,part?470:150);
      hull.phaseLock=true;
      const e=part?w.attach(hull,{sprite:'s2_node',hp:1000,noCollide:true},[0,-320]):hull;
      e.data.shotArmor=.52;
      draw(square(450));
      const impact=e.maxHp-e.hp;
      function burn(armor,charging=false){
        e.data.shotArmor=armor;
        e.data.charging=charging;
        const start=e.hp;
        w.progression.update(.25);
        return +(start-e.hp).toFixed(4);
      }
      return [impact,burn(.52),burn(1),burn(1.7),burn(.52,true),burn(.52)];
    }
    const coreFire=ember(), partFire=ember(true);
    function cut(span, closed = false) {
      setup('W1','W4');
      const root = w.spawn({sprite:'boss-leigong-core',radius:90,hp:1000,boss:{name:'雷公',phases:2},noCollide:true},450,470);
      root.phaseLock = root.invulnerable = true;
      const part = w.attach(root, {sprite:'boss-leigong-drum',radius:35,hp:270}, [0,-320]);
      draw(closed ? square(450) : [[450-span/2,150], [450+span/2,150]]);
      const first = part.maxHp-part.hp;
      for (let i = 0; i<66; i++) w.progression.update(1/60);
      return [first, part.maxHp-part.hp];
    }
    const shortCut = cut(44), fullCut = cut(180), drum = cut(0,true);
    // 连续涂同一处不会重复享受首斩。两道回笔各自沿用原笔力度，换目标和新破绽不受影响。
    function wet(strikes) {
      setup('W1','W4');
      const boss = w.spawn({sprite:'boss-leigong-core',radius:90,hp:2000,boss:{name:'雷公',phases:2},noCollide:true},450,270);
      boss.phaseLock=true;
      const stroke = () => draw([[388,270],[512,270]]);
      for (let i=0;i<strikes;i++) {stroke();for(let k=0;k<12;k++)w.tick(1/60);}
      const grace=p.invuln;
      const chain=w.chain, xp=w.progression.brushXP;
      for(let k=0;k<64;k++)w.tick(1/60);
      const total=boss.maxHp-boss.hp;
      // 等朱痕完全退去，以真实战斗时钟为准。
      for(let k=0;k<180 && boss.cut && boss.cut.until>=w.t;k++)w.tick(1/60);
      const delta=()=>{const hp=boss.hp;stroke();return hp-boss.hp;};
      const fresh = delta(), damp = delta();
      boss.data.shotArmor=1.6;
      const opened = delta();
      return {grace,chain,xp,total,fresh,damp,opened};
    }
    const spaced=wet(1), smeared=wet(3);
    // 首领弹口的静止弹只化金。有延时的弹从起飞算，近身反击与正常接弹仍可蓄势。
    function intercept(y,age,delay=0,sealed=false) {
      setup();
      p.x=450; p.y=980; p.entering=0;
      const boss=w.spawn({sprite:'boss-leigong-core',radius:90,hp:2000,boss:{name:'雷公',phases:2},noCollide:true},450,270);
      boss.phaseLock=true;
      w.bossPhaseLimit=60;
      const b=w.bullets.spawn(450,y,Math.PI/2,160,{delay});
      b.age=age;
      w.riposte.catch(b,sealed);
      for(let k=0;k<64;k++)w.riposte.update(1/60);
      const {count,charge}=w.riposte;
      return [b.dead,w.items.list.length,count,charge,boss.maxHp-boss.hp];
    }
    const catches=[intercept(280,0),intercept(280,.48,.32,true),intercept(305,.23),
      intercept(810,2),intercept(810,2,0,true),intercept(930,.08)];
    setup();
    p.x=450; p.y=980; p.entering=0;
    const pursuer=w.spawn({sprite:'boss-leigong-core',radius:90,hp:2000,boss:{name:'雷公',phases:2},noCollide:true},450,270);
    pursuer.phaseLock=true;
    w.bossPhaseLimit=60;
    for(let i=0;i<6;i++)w.riposte.catch(w.bullets.spawn(450,940,0,100,{}));
    const surge=[w.riposte.count,w.riposte.rush,w.riposte.charge];
    for(let k=0;k<420;k++)w.riposte.update(1/60);
    surge.push(w.riposte.rush,pursuer.maxHp-pursuer.hp);
    setup();
    const root = w.spawn({sprite:'boss-leigong-core',radius:90,hp:2000,boss:{name:'雷公',phases:2},noCollide:true},450,270);
    root.phaseLock=true;
    function swipe(len) {
      const hp=root.hp;
      draw([[450-len/2,270],[450+len/2,270]]);
      return hp-root.hp;
    }
    const light = [swipe(41),swipe(41),swipe(124)];
    root.data.phase=2;
    light.push(swipe(124));
    setup();
    heavy(450);
    for (let i=0;i<12;i++)draw([[438,150],[450,150],[462,150]]);
    const taps=[w.chain,w.progression.brushXP,w.progression.brushLevel];

    // 最接近笔尖的是自己来时的线。它不能把前段真正包住目标的环挤掉。
    setup();
    const mark = w.spawn({sprite:'e_chariot', hp:2000, noCollide:true}, 450, 250);
    draw([[120,200],[400,200],[500,200],[500,300],[400,300],[400,250]]);
    const magnet = [brush.sealed, mark.hp < mark.maxHp];
    setup();
    draw([[120,200],[500,200],[500,300]]);
    magnet.push(brush.stamps.length);
    setup('W2', 'W4');
    w.shop.state.sealCharges = 2;
    const a = heavy(300), b = heavy(600);
    draw([...square(300), ...square(600)]);
    w.progression.update(.5);
    const split = [a.maxHp - a.hp, b.maxHp - b.hp, brush.sealed, w.shop.state.sealCharges];

    setup('W2');
    w.shop.state.sealCharges = 2;
    const enemy = heavy(450);
    draw(square(450));
    w.progression.update(.2);
    draw(square(460));
    for (let i = 0; i < 48; i++) w.progression.update(1 / 60);
    const overlap = [enemy.maxHp - enemy.hp, brush.sealed, w.score];

    // 只防同一目标的重复结算。鱼鳍仍能被再次打断，新一阶段或封印自然结束后可以再封。
    setup();
    const fin = heavy(450);
    fin.phaseLock = true;
    fin.data.phase = 1;
    draw(square(450));
    for (let i = 0; i < 12; i++) w.tick(1 / 60);
    draw(square(450));
    const interrupted = fin.data.lastSealedAt === w.t && brush.sealed === 1;
    fin.data.phase = 2;
    draw(square(450));
    for (let i = 0; i < 170; i++) w.tick(1 / 60);
    draw(square(450));
    const refreshed = [interrupted, brush.sealed, fin.maxHp - fin.hp];

    setup();
    draw(Array(8).fill([[400,600], [420,600]]).flat());
    const short = p.invuln;
    draw([[400,600], [520,600]]);
    const protectedTime = p.invuln;
    w.bullets.spawn(p.x, p.y, 0, 0, { hard: true });
    for (let i = 0; i < 16; i++) w.tick(1 / 60);
    const early = p.deathbombT;
    for (let i = 0; i < 4; i++) w.tick(1 / 60);
    const late = p.deathbombT;
    setup();
    p.invuln = 2;
    draw([[400,600], [700,600]]);
    const longer = p.invuln;

    setup('Q2');
    const shield = w.companions.team[1];
    const delayed = w.bullets.spawn(p.x, p.y - 185, Math.PI / 2, 132, { delay: .23 });
    const hard = w.bullets.spawn(p.x + 25, p.y - 185, Math.PI / 2, 132, { delay: .23, hard: true });
    for (let i = 0; i < 12; i++) w.tick(1 / 60);
    const waiting = shield.active;
    for (let i = 0; i < 60; i++) w.tick(1 / 60);
    return { once, retraced, coreFire, partFire, split, overlap, refreshed, magnet, short, protectedTime, early, late, longer, waiting,
      shortCut, fullCut, drum, spaced, smeared, taps, light, catches, surge,
      blocked: delayed.dead && !hard.dead && shield.count === 1 };
  });
  console.log(result);
  assert.deepEqual(errors, []);
  assert.deepEqual(result.retraced, result.once);
  const [impact,armored,plain,exposed,charging,again]=result.coreFire;
  assert.ok(Math.abs(impact-260*.23)<1e-5 && Math.abs(armored-plain*.52)<1e-4,'收甲只减轻灼伤，不减落印');
  assert.ok(exposed>plain && charging===exposed && again===armored,'留圈应跟随首领每次开合和蓄力');
  assert.ok(result.partFire[1]>0 && result.partFire[1]===result.partFire[2],'拆除机关不受本体收甲影响');
  const [fresh,held,leaving,far,ring,near]=result.catches;
  assert.deepEqual(fresh,[true,1,0,0,0]);
  assert.deepEqual(held,fresh);
  assert.deepEqual(leaving.slice(0,4),[true,1,1,1]);
  assert.ok(leaving[4]>0 && far[4]>leaving[4]*3 && near[4]>far[4]);
  assert.equal(ring[4],far[4]*2);
  assert.deepEqual(near.slice(0,4),[true,1,1,2]);
  assert.deepEqual(result.surge.slice(0,4),[6,5,0,0]);
  assert.ok(result.surge[4]>6*near[4] && result.surge[4]<260);
  const {shortCut,fullCut,drum} = result;
  assert.ok(Math.abs(fullCut[1]-fullCut[0]*2.2)<.01 && fullCut[1]<100, '完整一挥应有两道回笔');
  assert.ok(shortCut.every((n,i)=>n>0 && n<fullCut[i]*.22), '极短划不能靠回笔取得全额伤害');
  assert.ok(drum[0]>0 && drum[0]<80, '圈住收甲的部件仍应减伤');
  const {spaced,smeared,taps}=result;
  assert.ok(smeared.total>spaced.total && smeared.total<spaced.total*1.15, '回笔重复全额伤害');
  assert.equal(smeared.chain,spaced.chain);
  assert.ok(smeared.xp<spaced.xp*1.15 && smeared.xp>=spaced.xp);
  assert.ok(spaced.grace>0 && !smeared.grace,'连划不能刷新护身');
  assert.ok(Math.abs(smeared.fresh-15.3)<.01 && smeared.damp<smeared.fresh*.1 && smeared.opened>smeared.fresh);
  const [probe,repeat,finish,next] = result.light;
  assert.ok(probe>0 && repeat<probe*.1 && finish>next*.8 && Math.abs(probe+finish-next)<.25,'试探短划、补斩或换阶段伤害错误');
  assert.ok(!taps[0] && taps[1]<.3 && taps[2]===1,'短划刷连击或经验');
  assert.deepEqual(result.magnet, [1,true,0]);
  assert.equal(result.once.hp, 672);
  assert.ok(Math.abs(result.once.burned - 35 * .85) < 1e-6);
  assert.deepEqual(result.split, [217,217,2,1]);
  assert.ok(Math.abs(result.overlap[0] - 230) < 1e-6);
  assert.deepEqual(result.overlap.slice(1), [1,3000]);
  assert.deepEqual(result.refreshed, [true,3,780]);
  assert.equal(result.short, 0);
  assert.equal(result.protectedTime, .3);
  assert.ok(result.early === 0 && result.late > 0);
  assert.equal(result.longer, 2);
  assert.ok(result.waiting === 0 && result.blocked);
} finally {
  await browser.close();
}
