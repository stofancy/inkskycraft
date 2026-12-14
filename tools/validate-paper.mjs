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
      for (const phase of [2, 3]) {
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
        } else check(b.register?.left === 1, '一次大招应拆掉一行名字');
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
      // 亮灯破碎或船帆会收走针，池里的同一对象可能已是另一发弹。逐帧验证这一发的存活段。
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

    // 自动开火也要给玩家留出侧移、夺印或飞到印下正射的时间。
    for (const action of ['stay','trace','shoot']) {
      const {register:book}=start(3);
      g.testRun.god=false;
      Object.assign(p,{power:4,missile:1,autoFire:true});
      dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft'}));
      until(()=>book.progress>.12,'自动射击提前代打官印');
      const seal=book.stamp;
      check(book.canTrace && book.lit===1 && Math.abs(seal.x-p.x)>120, '大印没有侧悬');
      if (action==='trace') {
        hold(54,'KeyC');
        check(book.returning && book.loosened && !book.stamp, '自动射击打断夺印');
      } else if (action==='shoot') {
        dispatchEvent(new KeyboardEvent('keyup',{code:'ShiftLeft'}));
        hold(22,seal.x>p.x?'ArrowRight':'ArrowLeft');
        check(seal.data.front && seal.data.shotArmor>1, '飞到官印正面没有亮出弱点');
        until(()=>!book.stamp||book.landed,'瞄准后大印没有落下');
        check(book.loosened && !book.landed && seal.hp<=0 && !p.deathbombT,'对准大印没能打落');
        check(book.rows.every(({part})=>part.hpFrac>.625 && part.hpFrac<=.8125),'射碎一印应各解一结');
      } else {
        until(()=>p.deathbombT>0,'原地持续开火意外躲过落印');
        check(book.landed && book.goal.x===p.x,'大印偏离预告');
      }
      dispatchEvent(new KeyboardEvent('keyup',{code:'ShiftLeft'}));
    }

    // 官印离手后才横穿半场，避免只在出生点测两侧。曾在 x=807 处让红圈与印面只差 3 像素。
    for (const diff of ['normal','hard']) for (const weapon of ['red','blue','purple']) for (const dir of [-1,1]) {
      const book=start(3,diff).register;
      g.testRun.god=false;
      p.setWeapon(weapon,false);
      // 普通难度刻意移到印下才开火。困难难度在横移时就持续开火。
      p.autoFire=diff==='hard';
      const toward=dir<0?'ArrowLeft':'ArrowRight', away=dir<0?'ArrowRight':'ArrowLeft';
      until(()=>book.stamp,'未掷印');
      hold(51,toward);
      check(Math.abs(p.x-450)>340 && !book.interceptDirection,'未贴边或红圈提前指路');
      const stamp=book.stamp;
      let last=stamp.x;
      until(()=>{
        check(Math.abs(stamp.x-last)<28,'红圈锁定时官印瞬移');
        last=stamp.x;
        return book.progress>.18;
      },'贴边未锁定');
      const danger=book.goal.x;
      check(book.interceptDirection===-dir && Math.abs(stamp.x-danger)>150,'贴边指向错误或印面压住落点');
      hold(22,away);
      check(book.goal.x===danger && stamp.data.front && !book.interceptDirection,'移到印下后仍在追踪或要求横移');
      p.autoFire=true;
      until(()=>!book.stamp || book.landed,'贴边正射未结束');
      check(!book.landed && book.loosened && !p.deathbombT && p.alive && p.lives===p.startLives,
        '贴边按指引射印无效 '+[weapon,dir,diff]);
    }

    // 印举到头顶、尚未向侧面展开时会和上行姓名重合。满级横划及两次回锋只该磨绳。
    const raised=start(3,'normal',1,{brushPower:5,passives:['W1','W4']}).register;
    until(()=>!p.entering,'未进入战场');
    hold(64,'ArrowUp');
    until(()=>raised.canTrace,'没有举印');
    const seal=raised.stamp, intact=seal.hp, row=raised.rows[0].part;
    check(Math.hypot(seal.x-row.x,seal.y-row.y)<20 && !raised.progress,'没让待展官印与名字重合 '+[seal.x,seal.y,row.x,row.y]);
    draw(t=>[row.x-105+210*t,row.y]);
    step(34);
    check(row.hp<row.maxHp && seal.hp===intact,'横划或回锋误伤待展官印 '+[intact,seal.hp]);

    // 贴近名册只横划名字，不再顺带磨掉旁边的官印。满级回锋也须留在笔路上。
    const near=start(3,'normal',1,{brushPower:5,passives:['W1','W4']}).register;
    until(()=>!p.entering,'未进入战场');
    hold(74,'ArrowUp');
    until(()=>near.progress>.16,'近身未展印');
    const sideSeal=near.stamp, sideHP=sideSeal.hp;
    const top=near.rows[0].part;
    draw(t=>[top.x-105+210*t,top.y]);
    step(22);
    check(top.hp<top.maxHp && sideSeal.hp===sideHP,'横划名签磨到了侧印');

    // 一级三色按住集中慢移，在最远和最近的展印位置也要来得及正射。
    for (const offset of [-41,0,41]) for (const weapon of ['red','blue','purple']) {
      const book=start(3,'hard').register;
      g.testRun.god=false;
      p.setWeapon(weapon,false);
      until(()=>!p.entering,'未进入战场');
      hold(74,'ArrowUp');
      if (offset) hold(Math.abs(offset),offset<0 ? 'ArrowLeft' : 'ArrowRight');
      until(()=>book.progress>.16,'近身没有落印预告');
      const stamp=book.stamp, x=stamp.x, danger=book.goal.x;
      check(Math.abs(p.y-510)<30 && Math.abs(x-450)>200 && x>=80 && x<=820 &&
        book.interceptDirection===Math.sign(x-p.x),'悬印或引导压住名签');
      const dx=x-p.x;
      p.autoFire=true;
      dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft'}));
      hold(Math.round(Math.abs(dx)*60/200),dx>0?'ArrowRight':'ArrowLeft');
      until(()=>!book.stamp || book.landed,'近身正射未结束');
      dispatchEvent(new KeyboardEvent('keyup',{code:'ShiftLeft'}));
      check(book.goal.x===danger && book.loosened && !book.landed && !p.deathbombT && p.alive && p.lives===p.startLives,
        '贴近名册时集中横移没赶上 '+[offset,weapon,x,p.x,stamp.hp]);
    }

    // 两笔削掉一部分朱绳。耗尽起笔余量后，不应逐帧白送墨。
    const rapid = start(3).register;
    p.ink = .38;
    for (const {part} of rapid.rows) draw(t => [part.x-120+240*t,part.y]);
    step(15);
    check(rapid.left===2 && rapid.rows.every(({part})=>part.hpFrac<1 && part.hpFrac>.75),
      '连划没有削绳，或直接跳过查封令');
    check(p.ink<w.progression.brushMods.minInk,'松手后不应无限补墨');
    until(()=>rapid.canTrace,'低墨时缺少悬印');
    check(p.ink>=w.progression.brushMods.minInk,'官印出手没给低墨玩家夺印机会');

    const order = start(3), r = order.register;
    until(() => r.stamp && r.progress > .1, '缺少落印预警');
    const {x, y} = r.stamp;
    draw(t => [x + 95*Math.cos(t*2*Math.PI), y + 95*Math.sin(t*2*Math.PI)]);
    check(!r.stamp && r.left === 2, '圈大印应只解除本次追击');
    const spent = p.ink;
    check(r.returning && !r.returning.repair && !w.targetable(r.returning.part), '满甲截印没有回墨或仍有危险判定');
    until(() => !r.returning, '印没有飞回朱雀', 48);
    check(p.ink>spent+.15, '回墨未生效');
    check(r.counters===1 && r.rows.every(({part})=>part.hpFrac===.625), '第一次圈印没有解开两行外结');
    hold(21, 'KeyC', 'ArrowLeft');
    check(r.left===2 && r.rows[0].part.hpFrac<.625,'内结仍在时应削绳');
    until(()=>r.lit===0 && r.progress>.1,'第二枚印没有转向云梭',390);
    hold(61,'KeyC');
    check(r.counters===2 && r.rows.every(({part})=>part.hpFrac===.25),'第二次圈印没能解开内结');
    hold(21, 'KeyC', 'ArrowLeft');
    check(r.left===1,'解结后横划应只消掉对应名字');
    hold(21, 'KeyC', 'ArrowRight');
    check(!r.left && r.swift && r.tearing,'连续截印撕令未触发回签');
    until(()=>order.phase===4,'撕令后未能出段');
    check(w.chapterPath.cloudShip?.release==='swift','两次截印未给后程留墨');

    // 不落笔也能在停火前射穿两行。中线贯穿仍应看到官印从朱雀转向云梭。
    const phaseFrames = () => Math.ceil(w.bossPhaseLimit*60)+30;
    const beam = start(3), decree = beam.register;
    p.setWeapon('blue',false);
    Object.assign(p,{x:450,y:960,power:5,missile:0,entering:0,autoFire:true});
    dispatchEvent(new KeyboardEvent('keydown',{code:'ShiftLeft'}));
    until(()=>decree.lit===1 && decree.canTrace,'中线开火跳过首印');
    until(()=>decree.lit===0 && decree.canTrace,'中线开火跳过压船',480);
    until(()=>!decree.left || !beam.enabled,'中线射击无法结束查封令',phaseFrames());
    dispatchEvent(new KeyboardEvent('keyup',{code:'ShiftLeft'}));
    check(!decree.left && !decree.swift,'纯射击未在停火前通关，或漏印仍得抢先奖励');

    const timeout = start(3), pending = timeout.register;
    hold(21,'KeyC','ArrowRight');
    const remaining = pending.rows[0].part.hp;
    check(remaining>0 && remaining<pending.rows[0].part.maxHp,'停火前缺少受损名签');
    until(() => !timeout.enabled, '查封令到时未能停火', phaseFrames());
    check(pending.left===2 && pending.rows[0].part.hp===remaining && !pending.stamp && !w.bulletCount(),
      '停火后必须保留实际剩余血量');
    hold(21,'KeyC','ArrowRight');
    check(pending.left===1,'停火后无法一笔补救');
    p.autoFire = true;
    until(() => timeout.phase === 4, '停火后无法用射击补救', 1200);
    check(w.chapterPath.cloudShip?.release==='delayed', '超时补救误判为抢先撕令');

    const distant = start(3);
    const topRow = distant.register.rows[0].part;
    p.setWeapon('purple',false);
    Object.assign(p,{x:450,y:1164,power:5,missile:0,entering:0});
    until(() => !distant.enabled, '底边等待查封令停火', phaseFrames());
    check(topRow.hp>0 && p.y-topRow.y>760 && !p.missile,'名签测试未覆盖远距无墨矢');
    p.autoFire = true;
    until(() => distant.phase===4,'紫电在底边射不到停火后的上行名签',1200);
    check(w.chapterPath.cloudShip?.release==='delayed','补救不应得到抢先奖励');

    // 先让船真实挨一次大印。落印后圈残影无效，下一次原地按住 C 可夺印补船甲。
    const damaged = start(3), ledger = damaged.register;
    until(() => ledger.lit===0 && ledger.landed, '官印没有拍到云梭', 850);
    const hit = ledger.stamp, dent = damaged.harbor.durability;
    draw(t => [hit.x+85*Math.cos(t*2*Math.PI),hit.y+85*Math.sin(t*2*Math.PI)]);
    check(dent<=75 && !ledger.returning, '圈落地残影不应修船');
    until(() => ledger.lit===1 && ledger.progress>.1, '缺少下一次夺印机会', 450);
    hold(61,'KeyC');
    check(ledger.left===2 && ledger.returning?.repair, '按住画笔未能夺印，或误消名字');
    until(() => !ledger.returning, '印没有飞回云梭', 48);
    check(damaged.harbor.durability>dent+20, '截印未能补甲');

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
