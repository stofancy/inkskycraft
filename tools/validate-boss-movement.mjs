// 三幕首领的站位回归。运行 node tools/validate-boss-movement.mjs [预览地址]。
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', headless: true, pipe: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5173/');
  await page.waitForFunction(() => window.__game?.state === 'title', { timeout: 60000 });
  await page.evaluate(async () => {
    const last = new Promise(r => requestAnimationFrame(r));
    window.requestAnimationFrame = () => 0;
    await last;
  });
  for (const diff of ['easy', 'normal', 'hard']) {
    const result = await page.evaluate(diff => {
      const g = window.__game, w = g.world, p = w.player;
      function check(ok, message) {
        if (!ok) throw Error([diff, w.currentCheckpoint, w.t.toFixed(2), message].join(' '));
      }
      function tick(frames = 1) {
        for (let i = 0; i < frames; i++) { g.input.poll(); g.update(1 / 60); }
      }
      function until(done, frames = 2100) {
        while (!done() && frames-- > 0) tick();
        check(done(), '未到达 ' + done);
      }
      function hold(code, frames) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        tick(frames);
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      }
      function begin(chapter, checkpoint, bossPhase, passives=[]) {
        g.toTitle();
        w.setDifficulty(diff);
        g.onTestStart({ chapter, checkpoint, bossPhase, god: false, fullInk: false, fullBombs: false,
          brushPower: 1, bombLevel: 1, companions: [], passives });
        p.autoFire = true;
      }
      const safe = () => p.lives === p.startLives && !p.deathbombT;
      const cue = name => w.enemies.find(n => !n.dead && n.data.cue === name);

      const held=new Set();
      function press(code,on) {
        if (held.has(code)===on) return;
        if(on)held.add(code);else held.delete(code);
        window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code}));
      }
      function steer(dx){
        press('ShiftLeft',Math.abs(dx)<72);
        press('ArrowLeft',dx < -10);
        press('ArrowRight',dx > 10);
      }
      function lift(){
        for(const code of held)press(code,false);
      }

      // 远处的主雷仍能命中，但副雷够不到两翼。实际演武配置，松开集中沿中线前飞。
      let wings;
      if (diff==='normal') {
        g.toTitle();
        w.setDifficulty(diff);
        g.onTestStart({chapter:1,checkpoint:'SPARROW',bossPhase:1,god:false,fullInk:false,fullBombs:false,
          brushPower:1,bombLevel:1,weapon:'purple',power:4,missile:1,companions:[],passives:[]});
        p.autoFire=true; p.y=990;
        press('ShiftLeft',true);
        until(()=>w.bossE&&w.bossPhaseLimit);
        const b=w.bossE, at=w.t;
        const parts=b.children.filter(e=>e.def.sprite==='b_sparrow_wing');
        check(parts.length===2 && w.hud(60).boss.hint.includes('前飞'),'后排雷弧缺少断翼提示');
        press('ShiftLeft',false);
        hold('ArrowUp',54);
        check(p.x===450 && Math.abs(p.y-612)<2 && !p.focus,'前飞距离或集中异常 '+[p.x,p.y,p.focus]);
        let heart=false;
        while(w.bossPhaseLimit&&b.data.phase===1&&b.hp>0&&w.t-at<17) {
          tick();
          check(safe(),'前飞连雷受击');
          if (w.hud(60).boss?.hint?.includes('打红心')) heart=true;
        }
        wings=+(w.t-at).toFixed(2);
        check(heart&&parts.every(e=>e.hp<=0)&&b.hp<=0,'未能断双翼并打破红心 '+[wings,b.hp,...parts.map(e=>e.hp)]);
      }

      // 两张同色牌，默认伙伴。仍用方向键追打，保留判定，不能用受伤后的复飞撑过。
      function pursue(chapter,id,phase,power,missile,aim) {
        begin(chapter,id,phase,['R1','R4']);
        Object.assign(p,{power,missile,y:930});
        w.companions.setTestSelection(null);
        press('ShiftLeft',true);
        until(()=>w.bossE&&w.bossPhaseLimit);
        const b=w.bossE, at=w.t;
        let last, react=0;
        while(w.bossPhaseLimit && b.hp>0 && b.data.phase===phase && w.t-at<24){
          const hint=b.data.hudHint??b.data.weakLabel;
          if(hint!==last){ last=hint; react=w.t+.19; }
          if(w.t>=react || id==='LEIGONG')steer(aim(b)-p.x);
          tick(6);
          check(safe(),'追打时受击 '+[id,hint,p.x]);
        }
        lift();
        check(b.hp<=0,'按提示横移却没能击破 '+id);
        return +(w.t-at).toFixed(2);
      }
      let swapped=false, ebb=false, flinched=false;
      const locks=pursue(1,'SPARROW',5,4,1,b=>{
        const hint=b.data.weakLabel;
        if(hint.includes('左'))swapped=true;
        return hint.includes('右')?540:hint.includes('左')?360:450;
      });
      // 刻意错过金环。水幕收回后沿船的一侧追射，不能把反潮奖励误计为补救。
      const tower=pursue(2,'PAGODA',2,6,3,b=>{
        if(b.data.hudHint?.includes('扇浪'))ebb=true;
        return ebb ? 450+b.data.bank*140 : 450;
      });
      const hammers=pursue(3,'LEIGONG',1,8,1,b=>{
        const parts=b.children.filter(n=>!n.dead&&n.def.sprite==='m_leigong_hammer');
        const hammer=parts.find(n=>n.frame===1)??parts[0];
        if(!hammer)return p.x;
        const beam=w.lasers.find(l=>!l.dead&&!l.fading&&l.o.follow===hammer&&l.o.warn-l.t<=.32);
        if(beam)flinched=true;
        return hammer.x+(beam?(hammer.x<450?63:-63):0);
      });
      check((swapped||diff==='easy')&&ebb&&flinched,'未覆盖换边、退潮或横移躲雷 '+[swapped,ebb,flinched]);

      // 上一阶段靠紫雷打掉两锁，下一阶段开始时战机就在中锁正中。
      begin(2, 'MIRAGE', 2);
      hold('Digit3', 1); hold('ArrowUp', 79);
      until(() => w.bossE?.data.phase === 3);
      const mid = w.bossE.data.parts[1], start = w.t;
      check(mid.data.volley && p.x === mid.x && p.y === mid.y && !w.bulletCount(), '中锁未预警');
      tick(20); hold('ArrowRight', 15);
      until(() => w.bulletCount(), 60);
      const warning = w.t - start;
      tick(24);
      check(warning >= .65 && safe(), '换阶段来不及躲弹');

      // 第一次落羽横移闪避。第二次贴顶不动，检查攻击确实落在预告通道里。
      begin(1, 'SPARROW', 1);
      hold('ArrowUp', 150);
      until(() => cue('featherRain'));
      tick(24); hold('ArrowRight', 14);
      until(() => !cue('featherRain'));
      until(() => cue('featherRain'));
      const { x, warn } = cue('featherRain').data.rain;
      check(safe() && x === p.x, '落羽偏离预警');
      until(() => p.deathbombT > 0, 150);
      check(w.bullets.list.some(b => b.dead && b.x === x && b.size === 16), '顶端仍可站桩');

      // 看眼甲和光柱的预警横移。八级火羽、一阶墨矢，无画笔、无泼墨、无无敌。
      begin(3, 'KUN', 1, ['R1','R4']);
      p.power=8;
      p.missile=1;
      until(()=>cue('whaleGaze'));
      const whale=w.bossE, eyes=whale.shotWindows, startGaze=w.t;
      let dodged=false;
      while (w.t-startGaze<23 && whale.hp>0 && whale.data.phase===1) {
        const open=eyes.find(n=>!n.dead && n.data.charging) ?? eyes.find(n=>!n.dead);
        if(!open)break;
        const threat=w.lasers.find(l=>!l.dead && !l.fading && eyes.includes(l.o.follow)
          && l.o.warn-l.t < .45 && Math.abs(p.x-l.x)<105);
        const eye=threat?.o.follow??open;
        const target=eye.x+(eye.mirror?-1:1)*(threat ? 61 : 10);
        if (threat) dodged=true;
        press('ShiftLeft',Math.abs(target-p.x)<58);
        press('ArrowLeft',p.x-target>10);
        press('ArrowRight',target-p.x>10);
        tick(6);
        check(safe(), '按预警追亮眼时受击 '+[p.x,p.y]);
      }
      lift();
      check(dodged && eyes.every(n=>n.dead && n.hp<=0),'未能横移打断双眼 '+eyes.map(n=>n.hp));
      const gaze=w.t-startGaze;
      until(()=>whale.data.phase===2);
      check(!whale.shotWindows && !whale.data.cue && !w.lasers.length, '转场后眼甲仍在挡弹或瞄准');

      // 鲲锁在边路时中弹，复飞回中不能触发反噬。下一次自己横移仍能脱身。
      begin(3, 'KUN', 4);
      p.autoFire = false;
      p.bombs = 0;
      hold('ArrowRight', 39);
      const pull = () => w.bossE?.data.weakLabel === '逆风横移，挣脱红线';
      until(pull);
      const kun = w.bossE;
      check(p.x > 620 && p.alive, '没能在边路引出吸口');
      p.invuln = 0;
      w.shoot(p.x, p.y, 0, 0, { shape: 'orb' });
      tick();
      check(!p.alive, '锁在旧列后未中弹');
      until(() => !pull());
      check(p.alive && p.entering > 0 && !kun.data.escaped && kun.hpFrac === 1, '复飞自动触发反噬');
      until(pull);
      hold('ArrowLeft', 49);
      until(() => !pull());
      // 反噬基础伤害 22%，抵扣鲸甲后约为 18.7%。
      check(kun.data.escaped && kun.hpFrac < .82, '复飞后主动横移不能反噬 '+[kun.data.escaped,kun.hpFrac,p.x,p.entering]);

      // 保住鹏翼的对照组。各难度的瞄准羽都应在旧机位留下中央弹。
      begin(3, 'PENG', 2);
      const eye = () => cue('arrayEye');
      until(() => eye()?.data.wingAim);
      const { aim } = eye().data.wingAim;
      until(() => w.bulletCount(), 90);
      check(w.bullets.list.some(b => Math.abs(b.angle - aim) < 1e-5), '瞄准弹从预警线两侧漏过');
      until(() => p.deathbombT > 0, 600);
      check(w.bullets.list.some(b => b.dead), '原地不动未被瞄准弹命中');

      // 只吃前三次火力不再能从底边自动拆净双翼。留翼时下一段的瞄准羽必须真的能打中。
      begin(3, 'PENG', 1);
      p.power = 4;
      hold('Digit3', 1);
      until(() => eye() || !safe(), 2400);
      check(safe() && w.bossE.data.brokenWings.includes(false), '四级雷弧在底边自动拆净鹏翼或没撑过首段');
      until(() => p.deathbombT > 0, 1200);
      check(!eye()?.data.recovery, '停火后仍会受到瞄准羽伤害');

      // 六级雷弧可以在限时内拆翼。原地等到停火仍需主动开锁，再用纯方向键和初级火羽解完整阵。
      begin(3, 'PENG', 1);
      p.power = 6;
      hold('Digit3', 1);
      until(() => eye(), 2400);
      check(w.bossE.data.brokenWings.every(Boolean), '六级雷弧未能拆掉两翼');
      until(() => eye()?.data.recovery, 2000);
      tick(750);
      check(safe() && eye()?.invulnerable && w.bossE.hpFrac === 1, '停火后自动破阵');
      p.power = 1;
      hold('Digit1', 1);
      hold('ArrowUp', 23);
      for (const name of ['左阵眼', '右阵眼', '中阵眼']) {
        until(eye);
        const n = eye();
        check(n.data.weakLabel === name, '阵眼跳过 ' + name);
        tick(32);
        const dx = n.x - p.x;
        hold(dx < 0 ? 'ArrowLeft' : 'ArrowRight', Math.round(Math.abs(dx) / 7));
        until(() => n.dead, 900);
      }
      until(() => w.trial?.kind === 'boss', 600);
      check(safe(), '停火补救期间受击');
      return { diff, wings,locks,tower,hammers,lockWarning: warning.toFixed(2), featherWarning: warn.toFixed(2), gaze:gaze.toFixed(2), eyes: 3 };
    }, diff);
    console.log(result);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
