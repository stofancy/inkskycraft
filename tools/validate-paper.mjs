// 演武纸龙。走实际关卡和输入路径，不改敌人血量，也不强制跳阶段。
// node tools/validate-paper.mjs [本地预览地址或离线 HTML 文件] [moves|pearl|ending]
// 三部分互不相干，可以同时跑。不写第三个参数就全跑。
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
  page.on('console', m => { if (m.type()==='info' && m.text().startsWith('纸龙')) console.log(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || /图片加载失败|INVALID_OPERATION|INVALID_FRAMEBUFFER/.test(m.text())) errors.push(m.text().slice(0,180));
  });
  await page.goto(url.href, {timeout: 60000});
  await page.waitForFunction(() => window.__game?.state === 'title', {timeout: 60000});
  const result = await page.evaluate(async (only) => {
    const on = part => !only || only === part;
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
    // 画里的眼睛由键盘点亮：按一下 C。
    function wake() {
      until(() => dragon()?.head.data.paperPen && p.entering <= 0, '开场没有等玩家点睛');
      until(() => dragon().unroll >= 1, '长卷没有摊开');
      check(dragon().bodies.every(b => !b.alpha) && dragon().loom > 2.5, '点睛之前只该有一颗大龙头');
      hold(3, 'KeyC');
      until(() => dragon().releaseT > .03, '键盘没有点上眼睛', 90);
    }
    function start(bossPhase, diff = 'normal', bombLevel = 1, kit = {}) {
      g.toTitle();
      w.setDifficulty(diff);
      g.onTestStart({chapter: 1, checkpoint: 'SERPENT', bossPhase, god: true,
        brushPower: 1, bombLevel, companions: [], passives: [], ...kit});
      p.autoFire = false;
      if (bossPhase === 1) wake();
      until(() => dragon()?.phase === bossPhase, '无法直达该段', 900);
      if (bossPhase === 1) check(dragon().loom === 1 && dragon().bodies.every(b => b.alpha === 1), '开打时身子没有收好');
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
    if (on('moves')) {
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
      if (phase===1) wake();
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
    }
    if (on('pearl')) {
    // 火团从肚里往嘴边走。打爆它，龙身留下破洞，珠子掉出来。
    const lit=(phase)=>{
      const b=start(phase);
      until(()=>b.pearl.state==='belly' && b.pearl.progress>.1,'纸龙没有养火',2600);
      return b;
    };
    const popped=(phase)=>{
      const b=lit(phase), at=w.t;
      p.autoFire=true;
      until(()=>{ p.x=b.pearl.x; p.y=1000; return b.pearl.state!=='belly'; },'火团没有结果',700);
      p.autoFire=false;
      check(b.pearl.state==='loose','一级火力对准了也打不爆火团 '+[b.pearl.state,b.move,b.pearl.hp.toFixed(0),b.perch?.state,p.weapon,p.power,(w.t-at).toFixed(1)]);
      console.info('纸龙 第'+phase+'段打爆火团 '+(w.t-at).toFixed(1)+'s');
      return b;
    };
    for (const route of ['fly','keyboard','pointer']) {
      const b=popped(1), bombs=p.bombs, hp=b.head.hp;
      check(b.bodies.some(n=>n.data.tearAt!==undefined) || b.perch,'打爆后龙身没有破洞');
      if (route==='fly') until(()=>{ p.x+=Math.sign(b.pearl.x-p.x)*Math.min(5,Math.abs(b.pearl.x-p.x)); p.y-=5; return b.pearl.state!=='loose'; },'飞过去没有接到',200);
      else {
        p.x=b.pearl.x; p.y=1000;
        const y=b.pearl.y;
        if (route==='keyboard') hold(34,'KeyC','ArrowDown');
        else draw(t=>[b.pearl.x,y-20+t*(990-y)]);
        until(()=>b.pearl.state!=='loose' || b.pearl.y-y>250,route+' 没有把珠子吹过来',60);
        // 吹近了再迎上去接。
        until(()=>{ p.x+=Math.sign(b.pearl.x-p.x)*Math.min(5,Math.abs(b.pearl.x-p.x)); p.y-=4; return b.pearl.state!=='loose'; },route+' 吹近了仍接不到',120);
      }
      check(b.pearl.state==='mine' && w.mantra.cast && p.bombs===bombs,'抢到珠子没有放出不耗库存的大招');
      until(()=>b.pearl.state==='home' || b.phase!==1,'珠子没有回到龙肚里',600);
      check(b.phase!==1 || hp-b.head.hp>250,'抢珠大招没有打疼纸龙 '+(hp-b.head.hp));
    }
    // 没人去抢，它就吞回去喷火。躲在山后没事，站在空处必中。
    for (const hide of [true,false]) {
      const b=popped(3), {peaks}=b.harbor;
      p.x=60; p.y=1130;
      until(()=>{ if(b.pearl.state==='loose'){ p.x=b.pearl.x<450?860:40; p.y=1150; b.harbor.captive=b.claws[0].part; } return b.move==='roar'; },'纸龙没有吞回珠子',900);
      until(()=>b.inferno,'没有吸气预告',200);
      g.testRun.god=true;
      let burnt=0;
      const fatal=p.onFatalHit;
      p.onFatalHit=()=>{ burnt++; };
      until(()=>{
        const m=b.head.anchor('mouth'), k=peaks.shelters(m.y)[0];
        check(k || b.tired,'喷火时没有可躲的山');
        if (k) {
          const d=Math.hypot(k.x-m.x,k.y-m.y);
          p.x=hide ? k.x+(k.x-m.x)/d*140 : (k.x<450 ? 800 : 100);
          p.y=hide ? Math.min(1150,k.y+(k.y-m.y)/d*150) : 700;
          if (!hide && peaks.onLine(m.x,m.y,p.x,p.y)) p.x=450;
        }
        p.entering=0;
        return b.tired || b.move!=='roar';
      },'火没有停',500);
      p.onFatalHit=fatal;
      check(hide ? !burnt : burnt>10,(hide?'躲在山后仍被烧到 ':'站在空处没有被烧到 ')+burnt);
    }
    // 云梭被抓走以后，把龙打疼就能抢回来。
    {
      const b=start(2);
      until(()=>b.harbor.captive,'不去救时云梭没有被抓走',1200);
      until(()=>b.pearl.state==='belly','被抓后没有养火',2600);
      // 等火点着的这段时间它可能自己撞过山，撞疼了也会撒手。
      b.harbor.captive ??= b.claws.find(a=>a.fallen===Infinity).part;
      p.autoFire=true;
      until(()=>{ p.x=b.pearl.x; p.y=1000; return b.pearl.state!=='belly'; },'火团没有结果',700);
      p.autoFire=false;
      check(!b.harbor.captive,'打爆火团后云梭没有脱身');
    }
    // 站在山后引它扑过来，它会一头撞进山里。
    {
      const b=start(3);
      until(()=>b.move==='bite',' 没有扑咬',2600);
      const {peaks}=b.harbor;
      let rams=0;
      for (let i=0;i<5 && !rams;i++) {
        until(()=>b.move==='bite' && b.age<.1,'没有再次扑咬',4000);
        const k=peaks.shelters(b.launch.y)[0];
        if (k) {
          // 机位在起手时锁定，躲到山后再让它重新瞄准。
          p.x=k.x; p.y=Math.min(1120,k.y+190);
          b.start('bite');
          until(()=>b.drive?.kind==='stuck' || b.move!=='bite','扑咬没有结束',400);
          if (b.drive?.kind==='stuck') rams++;
        }
        step(30);
      }
      check(rams,'躲在石柱后没有引它撞上来');
    }
    // 打断脚下的峰，或两笔横贯山腰，它会摔下来把珠子呛出来。
    {
      const b=start(3);
      until(()=>b.perch?.state==='hold','没有盘上石峰',2400);
      const {peak}=b.perch;
      for (let i=0;i<2 && b.perch?.state==='hold';i++) {
        p.ink=1;
        draw(t=>[peak.x-150+300*t,peak.y+45]);
        step(12);
      }
      check(b.perch?.state==='fall' && peak.brokenAt<Infinity && b.pearl.state==='loose','横划断山没有让它摔下来');
    }
    }
    if (on('ending')) {
    const waited=start(3);
    until(()=>waited.phase===4,'断峰段超时没有进入末段',Math.ceil(w.bossPhaseLimit*60)+900);
    check(w.chapterPath.cloudShip?.release==='delayed','超时不应得到抢先奖励');

    const last = start(4);
    const lastLimit = w.bossPhaseLimit;
    until(() => last.burning >= 0, '失控超时未撤走', Math.ceil(lastLimit*60) + 700);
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
    }
    return casts;
  }, process.argv[3]);
  assert.deepEqual(errors, []);
  console.log('通过 ' + (process.argv[3] ?? '全部') + (result.length ? ' ' + JSON.stringify(result) : ''));
} finally {
  await browser.close();
}
