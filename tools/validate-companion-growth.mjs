// node tools/validate-companion-growth.mjs [本机开发地址] [可选截图目录]
import puppeteer from 'puppeteer-core';
import { mkdir } from 'node:fs/promises';

const [base='http://127.0.0.1:5173/', out] = process.argv.slice(2);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome',
  headless: true, pipe: true, args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  await page.setViewport({width:1440,height:900});
  await page.goto(base+'?stage=1&god=1&diff=normal');
  await page.waitForFunction(()=>window.__game?.state==='playing',{timeout:60000});
  await page.evaluate(()=>{window.requestAnimationFrame=()=>0;});
  await new Promise(resolve=>setTimeout(resolve,150));
  const result = await page.evaluate(()=>{
    const g=window.__game, w=g.world, c=w.companions, p=w.player, [yan,dun,yuan,pan]=c.team;
    const check=(test,label)=>{if(!test)throw new Error(label);};
    const near=(a,b)=>Math.abs(a-b)<1e-6;
    // 伙伴使用实际出战、世界伤害和敌弹对象，仅单独推进伙伴时钟，隔离自机火力与被动回墨。
    const tick=n=>{while(n-->0)c.update(1/60);};
    const stage=()=>{
      w.resetStage(); w.progression.talents.clear(); p.entering=0; p.x=450; p.y=850;
      p.firing=false; p.autoFire=false; p.ink=.8; c.resetStage();
    };
    const enemy=(x=450,y=570)=>w.spawn({sprite:'e_hornet',hp:1000},x,y);
    const shot=(x=dun.x,y=dun.y,hard=false)=>w.bullets.spawn(x,y,Math.PI/2,100,{hard});
    const levels=(l,x)=>c.team.every(s=>s.level===l && s.xp===x);
    w.newGame(); g.input.axisX=g.input.axisY=0; g.input.down=()=>false;
    stage();
    check(!c.burst('chiyan') && !c.burst('moyuan'),'无目标');
    const gone=enemy(); p.ink=.25; c.supply(); w.remove(gone); p.ink=.8; tick(90);
    check(yan.xp===0 && dun.xp===0 && pan.xp===0,'未命中、未挡弹或未补墨');
    c.resetRun(); stage(); enemy(); p.firing=true; w.progression.talents.set('Q1',1); tick(900);
    check(c.stats.damage>0 && c.stats.bound>0 && levels(1,0),'挂机不刷经验');

    c.resetRun(); stage(); enemy();
    for(let cast=1;cast<=5;cast++){
      p.ink=.22; check(c.supply(),'合击'); tick(25);
      for(let i=0;i<7;i++)shot();
      tick(215);
      check(dun.count===6 && c.stats.blocked===6*cast,'每次最多六发');
      check(levels(...[[1,1],[2,0],[2,1],[2,2],[3,0]][cast-1]),'升级门槛 '+cast);
      if(cast===3){
        const saved=w.captureStageStart(); stage();
        check(levels(2,1) && c.stats.blocked===18,'跨幕保留');
        c.resetRun(); w.restoreStageStart(saved);
        check(levels(2,1) && dun.effective===18 && c.stats.blocked===18,'开幕快照');
        enemy();
      }
    }
    check(w.hud(60).companions.every(s=>s.level===3 && s.xp===0),'HUD 同步');
    stage();
    // 收笔时的原目标随后被击破。新目标落在同心范围内，折返敌人在其外。
    for(const id of ['W1','Q1','Q4']) w.progression.talents.set(id,1);
    const old=enemy(450,650), target=enemy(450,440), splash=enemy(550,440);
    w.combos.record('shoot','red');
    check(w.combos.record('brushRelease')==='drawcut','回笔再斩');
    tick(20); w.remove(old); tick(38);
    const rear=enemy(450,650); tick(45);
    check(target.maxHp-target.hp===22 && splash.maxHp-splash.hp===22 && rear.maxHp-rear.hp===12,'改追、同心与燕返各一次');
    stage();
    w.progression.talents.set('W2',1);
    const a=enemy(500,640), b=enemy(600,540), d=enemy(410,490);
    b.phaseLock=true; a.data.lastSealedAt=b.data.lastSealedAt=w.t; // 只标圈里的敌机
    w.combos.record('brushRelease');
    check(w.combos.record('seal')==='prison' && c.isMarked(a) && c.isMarked(b) && !c.isMarked(d),'留圈双缚');
    check(b.companionSpeed===1 && c.weaknessBonus(b)===1.18,'首领标记不减速');
    tick(60); w.damage(a,2000); tick(1); check(c.isMarked(d),'转移余时');
    tick(120); check(!c.isMarked(d) && b.companionSpeed===1 && d.companionSpeed===1,'标记不续时');
    stage();
    for(const id of ['Q2','Q4'])w.progression.talents.set(id,1);
    const counter=enemy(); p.ink=.55; c.burst('laodun'); tick(30);
    const side=shot(dun.x+84,dun.y+55), hard=shot(dun.x,dun.y,true);
    shot(); tick(1);
    check(side.dead && !hard.dead && near(p.ink,.61) && counter.maxHp-counter.hp===12,'侧盾、硬弹、同心与首挡反击');
    stage(); p.ink=.2; c.burst('suanpan'); tick(80); check(near(p.ink,.32),'分两次补墨');
    check(w.brush.pointerDown(7,220,470),'可以起笔'); w.brush.pointerMove(7,530,470,true);
    const cost=p.ink; tick(180); check(near(p.ink,cost+.04),'收笔只返一次');
    c.resetRun(); check(levels(1,0) && c.team.every(s=>!s.effective),'新局清空');
    stage(); enemy();
    for(let i=0;i<2;i++){c.supply();tick(30);shot();tick(i===0?170:33);}
    g.render();
    const text=document.querySelector('.battle-notice')?.textContent;
    check(text?.includes('2级'),'升级提示');
    return {text,gl:g.r.gl.getError()};
  });
  if(out){
    await mkdir(out,{recursive:true});
    await new Promise(resolve=>setTimeout(resolve,460));
    await page.screenshot({path:out+'/upgrade.png'});
  }
  console.log('伙伴成长回归通过',result);
} finally { await browser.close(); }
