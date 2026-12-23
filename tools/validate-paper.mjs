// 演武纸龙。走实际关卡和输入路径，不改敌人血量，也不强制跳阶段。
// node tools/validate-paper.mjs [本地预览地址或离线 HTML 文件]
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  const source = process.argv[2] ?? 'http://127.0.0.1:5173/';
  const url = /^(https?|file):/.test(source) ? new URL(source) : pathToFileURL(source);
  if (url.protocol === 'file:') await page.setOfflineMode(true);
  page.on('console', m => { if (m.type()==='info' && m.text().startsWith('断峰')) console.log(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || /图片加载失败|INVALID_OPERATION|INVALID_FRAMEBUFFER/.test(m.text())) errors.push(m.text().slice(0,180));
  });
  await page.goto(url.href, {timeout: 60000});
  await page.waitForFunction(() => window.__game?.state === 'title', {timeout: 60000});
  const result = await page.evaluate(async () => {
    const raf = requestAnimationFrame.bind(window);
    window.requestAnimationFrame = () => 0;
    await new Promise(resolve => raf(resolve));
    const g = window.__game, w = g.world, p = w.player;
    g.input.onFirstGesture = null;
    const dragon = () => w.bossE?.data.paperBattle;
    function step(frames = 1) {
      for (let i = 0; i < frames; i++) {
        g.input.poll();
        g.update(1 / 60);
      }
    }
    function check(ok, message) {
      if (!ok) throw Error(message + ' @ ' + w.t.toFixed(2) + 's，第' + dragon()?.phase + '段');
    }
    function until(test, message, max = 300) {
      for (let i = 0; i < max && !test(); i++) step();
      check(test(), message);
    }
    function start(bossPhase, diff = 'normal', bombLevel = 1, kit = {}) {
      g.toTitle();
      w.setDifficulty(diff);
      g.onTestStart({chapter: 1, checkpoint: 'SERPENT', bossPhase, god: true,
        brushPower: 1, bombLevel, companions: [], passives: [], ...kit});
      p.autoFire = false;
      until(() => dragon()?.phase === bossPhase, '无法直达该段');
      return dragon();
    }
    function hold(frames, ...codes) {
      for (const code of codes) dispatchEvent(new KeyboardEvent('keydown', {code}));
      step(frames);
      for (const code of codes) dispatchEvent(new KeyboardEvent('keyup', {code}));
      step(4);
    }
    function draw(path) {
      check(w.brush.pointerDown(1, ...path(0)), '无法落笔');
      for (let i = 1; i <= 32; i++) w.brush.pointerMove(1, ...path(i / 32), i === 32);
      step(4);
    }

    // 用一整次施放覆盖多个真实分件，防止回旋、落雷或余波再次拆掉下一目标。
    const casts = [];
    for (const [diff, weapon, level] of [['normal','red',1], ['hard','blue',3], ['easy','purple',5]]) {
      for (const phase of [2]) {
        const b = start(phase, diff, level);
        const hook = b.harbor.chain;
        p.setWeapon(weapon, false);
        hold(1, 'KeyX');
        check(w.mantra.cast?.color === weapon, '未发动' + weapon);
        until(() => !w.mantra.cast, '大招未结束', 360);
        step(4);
        check(dragon() === b && b.phase === phase && b.head.hp > 0, '一次大招跳过整段');
        if (phase === 2) {
          check(b.claws.filter(a => a.part.hp <= 0).length === 1, '大招未单独拆掉出击爪');
          check(hook?.cut < Infinity && hook.counter && hook.claw.hp <= 0 && b.harbor.durability > 90, '大招未解救云梭');
        }
        casts.push({phase, diff, weapon, level, hp: b.head.hp});
      }
    }

    // 实际沿墙停留。直针至少留一秒，过了锁定点才移开也不会被追着拐弯。
    const tracked = new Set();
    for (const [phase,side] of [[1,-1],[1,1],[2,-1],[2,1]]) {
      g.toTitle();
      w.setDifficulty('normal');
      g.onTestStart({chapter:1,checkpoint:'SERPENT',bossPhase:phase,god:false,
        brushPower:1,bombLevel:1,companions:[],passives:[]});
      p.setWeapon('purple',false);
      Object.assign(p,{power:5,missile:1,autoFire:true});
      const toward=side>0 ? 'ArrowRight' : 'ArrowLeft';
      dispatchEvent(new KeyboardEvent('keydown',{code:toward}));
      until(()=>dragon()?.pinMark, '久停没有锁定旧机位', 1500);
      dispatchEvent(new KeyboardEvent('keyup',{code:toward}));
      const b=dragon(), pin=b.pinMark, q=pin.bullet, a=q.angle;
      check(b.phase===phase && !b.tether && pin.x===p.x && pin.y===p.y &&
        pin.travel>=1 && Math.abs(q.angle-w.aim(q.x,q.y))<1e-5, '点名没有留下脱身时间');
      check(Math.abs(pin.x-450)>400 && !q.hard, '点名位置或消弹属性错误');
      // 朱印破碎或船帆会收走针，池里的同一对象可能已是另一发弹。逐帧验证这一发的存活段。
      const back = side>0 ? 'ArrowLeft' : 'ArrowRight';
      dispatchEvent(new KeyboardEvent('keydown',{code:back}));
      for(let i=0;i<9;i++){
        step();
        if(q.flightId===pin.flight && !q.dead){
          check(q.angle===a,'直针随移位改变了落点');
          if(Math.abs(pin.x-p.x)>48) tracked.add(phase);
        }
      }
      dispatchEvent(new KeyboardEvent('keyup',{code:back}));
      check(Math.abs(pin.x-p.x)>48, '未实际离开直针落点');
      until(()=>!b.pinMark, '移开后残留点名', 200);
    }

    check(tracked.size===2, '两段都应实际躲过存活的直针');
    for (const route of ['keyboard','pointer','dodge']) {
      const b=start(1);
      until(()=>b.cord && b.warning, '首段缺少龙爪引线');
      const {line}=b.cord, target=b.target;
      if (route==='dodge') {
        hold(32,'ArrowLeft');
        until(()=>b.landedAt, '龙爪未按预告着地');
        const palm=b.claw.local(0,32);
        check(Math.hypot(palm.x-target.x,palm.y-target.y)<2 && !b.gripAt && !b.cord,
          '扑击落点偏离预告，或未能避开');
      } else {
        if(route==='keyboard') hold(22,'KeyC','ArrowRight');
        else draw(t=>[line[12]-130+t*260,line[13]]);
        check(b.cord?.cut<Infinity && b.exposed && !b.head.data.paperPen,'横笔未能截停扑击');
        step(110);
        check(!b.landedAt && !b.cord && !b.gripAt,'断线后仍有抓取或落爪');
      }
    }
    for (const route of ['keyboard', 'pointer', 'shoot']) {
      const b = start(2);
      until(() => b.harbor.chain?.hooked, '未实际钩到云梭');
      const link = b.harbor.chain;
      if (route === 'keyboard') hold(21, 'KeyC', 'ArrowRight');
      if (route === 'pointer') draw(t => [link.line[12] + 120 - 240*t, link.line[13]]);
      if (route === 'shoot') {
        const dx = link.claw.x - p.x;
        hold(Math.round(Math.abs(dx) / 7), dx > 0 ? 'ArrowRight' : 'ArrowLeft');
        p.autoFire = true;
        until(() => link.cut < Infinity, '移到爪下仍未能射断钩爪');
      }
      check(link.cut < Infinity && b.tether?.stagger > 0, route + '未让纸龙松爪后仰');
    }

    // 石峰随江面往下走，出画后有新的接上。
    {
      const b=start(1), {peaks}=b.harbor, first=[...peaks.list], y0=first[0].y;
      step(180);
      check(first[0].y-y0>140 && peaks.travelled>140,'石峰没有随江面下移');
      step(900);
      check(peaks.list.length>=3 && peaks.list.some(n=>!first.includes(n)),'石峰没有续上');
    }
    const perched=(phase,god)=>{
      const b=start(phase);
      g.testRun.god=god;
      until(()=>b.perch?.state==='hold','没有盘上石峰',2400);
      return b;
    };
    // 躲在别的峰后，火扫过来烧的是石头。站在空处不动会被扫中。
    const breath={};
    for (const hide of [true,false]) {
      let b, cover;
      for (let i=0;i<6;i++) {
        b=perched(3,true);
        cover=b.harbor.peaks.list.find(n=>n!==b.perch.peak && n.brokenAt===Infinity && n.y>b.head.y+150 && n.y<900);
        if (cover) break;
      }
      check(cover,'盘峰时没有可躲的石峰');
      const h=b.head, before=b.harbor.peaks.blocked;
      let hits=0;
      until(()=>{
        const a=Math.atan2(cover.y-h.y,cover.x-h.x), d=hide ? 135 : 0;
        // 贴着石峰背面随它一起往下退。
        if (hide) { p.x=cover.x+Math.cos(a)*d; p.y=Math.min(1130,cover.y+Math.sin(a)*d); }
        else { p.x=h.x>450?h.x-90:h.x+90; p.y=Math.min(1100,h.y+330); }
        p.entering=0; p.invuln=0;
        if (b.breath?.touches(p.x,p.y)) hits++;
        return !b.breathing || b.breathing.sweep===2;
      },'横扫没有结束',400);
      breath[hide?'hidden':'open']=hits;
      if (hide) check(!hits && b.harbor.peaks.blocked>before,'躲在峰后仍被火烧到 '+hits);
      else check(hits>0,'站在空处没有被扫中');
    }
    // 打断脚下的峰，或一笔横贯山腰，龙都会摔下来露出龙首。
    const fallen={};
    for (const route of ['shoot','stroke']) {
      const b=perched(3,true), {peak}=b.perch, hp=b.head.hp, at=w.t;
      if (route==='shoot') {
        p.autoFire=true;
        until(()=>{ p.x=peak.x; p.y=peak.y+330; return b.perch?.state==='fall'; },'普通火力打不断石峰',600);
      } else for (let i=0;i<2;i++) {
        p.ink=1;
        draw(t=>[peak.x-150+300*t,peak.y+45]);
        step(12);
      }
      check(b.perch?.state==='fall' && peak.brokenAt<Infinity && b.exposed && b.head.hp<hp-150,route+' 没有让纸龙摔下来');
      fallen[route]=+(w.t-at).toFixed(1);
      console.info('断峰 '+route+' '+fallen[route]+'s');
      until(()=>!b.perch || b.perch.state!=='fall','纸龙没有重新飞起',400);
    }
    const waited=start(3);
    until(()=>waited.phase===4,'断峰段超时没有进入末段',Math.ceil(w.bossPhaseLimit*60)+900);
    check(w.chapterPath.cloudShip?.release==='delayed','超时不应得到抢先奖励');

    const last = start(4);
    const lastLimit = w.bossPhaseLimit;
    until(() => last.burning >= 0, '失控超时未撤走', Math.ceil(lastLimit*60) + 20);
    check(last.burning-last.phaseAt >= lastLimit-.03, '没打掉失控段却提前退场');
    check(!w.enemies.some(e => w.targetable(e)), '烧解阶段仍有锁定目标');
    check(last.head.data.bossResult === 'survived', '停火等待不应得到大破奖励');
    until(() => w.inheriting, '离场后未传授纸替身', 240);
    check(!!w.paperDecoy.bond, '纸替身未学会');
    until(() => !w.bossE, '传招演出未结束', 180);
    step();
    check(!w.enemies.some(e => e.info.id.startsWith('pd-')), '离场后仍残留纸龙部件');

    // 演武直达铜雀第二段，预置此前三名桥工与船甲。开帆后的选择完全由方向键完成。
    for (const [armor, join, expected] of [[49,true,.08],[50,true,.16],[100,false,0]]) {
      g.toTitle();
      g.onTestStart({chapter:1,checkpoint:'SPARROW',bossPhase:2,god:true,companions:[],passives:[]});
      p.autoFire=false;
      w.recordRescue(3);
      w.chapterPath.cloudShip = {armor,release:'free'};
      const escort = () => w.enemies.find(e=>!e.dead && e.data.cloudEscort)?.data.cloudEscort;
      until(() => escort()?.counter, '桥工断供后没有余帆', 600);
      const sail = escort().counter, body = w.bossE, before = body.hp;
      check(!w.liveEnemies().some(e=>e.data.weakLabel==='供墨桩'), '桥工未能断供');
      if (join) hold(28, sail.x<p.x ? 'ArrowLeft' : 'ArrowRight');
      until(() => !escort()?.counter, '余帆未收起');
      check(!!sail.rebound===join && Math.abs((before-body.hp)/body.maxHp-expected)<.001, '余帆合击判定或伤害有误');
      until(() => !escort(), '云梭没有返航');
      check(w.chapterPath.cloudShip.armor===armor && !body.data.hudHint, '合击残留船甲消耗或操作提示');
    }
    return casts;
  });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({casts: result, fixedPins:4, cut: ['keyboard', 'pointer', 'shoot'], sealed:true, caught:true, sails:[1,2,0], withdrew:true, learned:true}));
} finally {
  await browser.close();
}
