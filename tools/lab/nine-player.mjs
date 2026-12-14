// 在浏览器内执行。录制和跨阵号试打共享同一套输入，只用方向、集中、换色、选技和鼠标笔画。
export function playNine(seed=1745,learn=true) {
  const g=window.__game, w=g.world, p=w.player, rec=window.recorder;
  const {key,marks,time}=rec;
  const down=new Set();
  function press(code,active) {
    if(!!active===down.has(code)) return;
    key(code,active);
    if(active) down.add(code); else down.delete(code);
  }
  const log=(...args)=>marks.push([+time().toFixed(2),...args]);
  let wave=-1, start=0, frame=0, choice=0, end=0, pen=null, lastCut=-180, lastPose='', lives=0;
  function stroke(duration,sample){
    if(!w.brush.pointerDown(1,...sample(0)))return;
    pen={duration,sample,age:0};
    lastCut=frame;
  }
  function steer(x,focus){
    const d=x-p.x;
    press('ArrowLeft',d<(focus?-2:-4));press('ArrowRight',d>(focus?2:4));
    press('ShiftLeft',focus);
  }
  g.onNineStart(seed);
  const n=w.nine;
  const pattern=[];
  let eclipse=0, redUntil=0;
  rec.advance=steps=>{
    for(let i=0;i<steps;i++){
      frame++;
      if(g.state==='results'){
        for(const code of down)press(code,false);
        rec.tick();
        if(++end===120)return true;
        continue;
      }
      if(g.state==='growth'){
        if(!choice)for(const code of down)press(code,false);
        ++choice;
        if(learn && n.lesson)press('ArrowRight',choice===27 || choice===47);
        press('Enter',choice===(learn?158:85));
        rec.tick();
        continue;
      }
      if(choice){press('Enter',false); choice=0;log('所学',...w.progression.passiveHud().map(t=>t.name));}
      if(wave!==n.index){
        wave=n.index;start=frame;lastPose='';
        log('开阵',wave+1,n.route[Math.floor(wave/3)].name,p.weapon,p.power,p.lives,p.ink.toFixed(2));
        pattern.push({wave:wave+1,at:time(),t:w.t});
      }
      const elapsed=frame-start,b=w.bossE;
      if(lives!==p.lives){
        lives=p.lives;
        log('余命',lives,Math.round(p.x),Math.round(p.y));
      }
      if(b?.data.hudHint && lastPose!==b.data.hudHint){
        lastPose=b.data.hudHint;
        log(lastPose,Math.round(b.hp),p.weapon,Math.round(p.x),w.grazeBurst.feathers,n.countered);
      }
      let aim=450,focus=false,gun=1;
      if(wave%3!==2){
        const flock=w.liveEnemies().filter(e=>!e.parent && e.y>70 && e.y<850 && w.targetable(e));
        const lead=flock.reduce((best,e)=>!best||e.y>best.y?e:best,null);
        if(lead)aim=lead.x;
        gun=wave<3?1:wave<6?2:3;
        const order=n.order;
        if(order&&!pen&&p.ink>.36&&order.until-w.t>0.22){
          const {x,y,r}=order;
          stroke(36,k=>[x+r*Math.sin(2*Math.PI*k),y-r*Math.cos(2*Math.PI*k)]);
          if(pen)log('圈令',wave+1,n.defeated,n.quota);
        }
        // 晓山尚未学传招。大队还没打够印时多留一次横斩机会，余墨仍够醒狮圈封。
        const reserve=wave<2 && n.quota>=5 && n.defeated<n.quota ? .52 : .64;
        if(lead&&!pen&&p.ink>reserve && frame-lastCut>100){
          const row=flock.filter(e=>Math.abs(e.y-lead.y)<92);
          if(row.length>=2 || elapsed>90){
            const x0=Math.max(10,Math.min(...row.map(e=>e.x))-80),x1=Math.min(890,Math.max(...row.map(e=>e.x))+80);
            const y=lead.y+6;
            // 左翼画半笔，另一翼交给镜像的鲤鱼。冷却中或只有一侧来敌时照常横斩。
            const mirror=wave>=6 && x0<380 && x1>520 &&
              w.progression.passiveHud().some(t=>t.id==='nine-twin' && !t.timer);
            const tip=mirror?453:x1;
            stroke(mirror?24:16,k=>[x0+(tip-x0)*k,y+25*Math.sin(k*Math.PI)]);
          }
        }
      }else if(wave===2){
        if(b)aim=b.x;
        if(b?.data.charging && !n.countered && !pen){
          const {x,y}=b;
          stroke(32,k=>[x+82*Math.sin(2*Math.PI*k),y+78*Math.cos(2*Math.PI*k)-10]);
        }
        focus=b?.data.shotArmor>1;
      }else if(wave===5){
        gun=2;
        // 金印记下首轮破招，下一次换岸仍得拆影，否则另一鳍会倒织一层网。
        const shade=b?.children.find(e=>!e.dead && w.targetable(e));
        // 首轮用集中光束，换岸后改用圈封拆紫影，机身留在真鲤一侧追打。
        if(n.countered && shade && !pen && p.ink>.55 && frame-lastCut>100){
          const {x,y}=shade;
          stroke(32,k=>[x+88*Math.sin(2*Math.PI*k),y+84*Math.cos(2*Math.PI*k)]);
        }
        aim=n.countered ? b?.x??450 : shade?.x??450-n.route[1].side*220;
        focus=Math.abs(p.x-aim)<46;
        // 铜铃撞空时把第一响留给真鲤。换红散射一秒，第二响时跟上换岸。
        if(learn && n.countered && !(n.contact&1) && b && w.targetable(b) &&
            Math.abs(p.x-b.x)<50 && w.progression.passiveHud().some(t=>t.gesture==='换色' && !t.timer)){
          redUntil=frame+60;
        }
        if(frame<redUntil)gun=1;
      }else if(wave===8){
        gun=3;
        // 第一轮在翼内擦三羽。留半拍看清日蚀锁线，再以紫电回击。第二轮横移穿出光束。
        const lane=450+n.route[2].side*140;
        aim=!n.countered?lane:b?.x??450;
        eclipse=b?.data.charging?eclipse+1:0;
        if(n.countered&&eclipse>24)aim=450;
        focus=eclipse>=51 && w.grazeBurst.ready;
        // 杂兵已经被主炮扫光时，等金乌收翼再借鲤。镜鱼瞄对岸，纸伞从下方起笔。
        if(learn && n.countered && !(n.contact&2) && b && w.targetable(b)
            && !pen && p.ink>.44 && frame-lastCut>100){
          const art=w.progression.passiveHud().find(t=>t.gesture==='收笔' && !t.timer);
          if(art){
            const x=art.id==='nine-twin'?900-b.x:b.x, y=b.y+(art.id==='nine-parasol'?135:0);
            stroke(22,k=>[Math.min(883,Math.max(17,x-135+270*k)),y+18*Math.sin(k*Math.PI)]);
          }
        }
        // 日蚀散去时金乌下沉，趁收翼圈住鸟心。先让三羽回击和上面的借招出手。
        if(n.countered && b?.data.shotArmor>1 && w.targetable(b) && !pen && p.ink>.44 && frame-lastCut>100){
          const {x,y}=b;
          stroke(32,k=>[x+92*Math.sin(2*Math.PI*k),y+48+92*Math.cos(2*Math.PI*k)]);
        }
      }
      // 残机吃紧时用决死泼墨自救，保留约 0.2 秒反应时间。仍消耗实际库存。
      const rescue=p.lives<=1 && p.deathbombT>0 && p.deathbombT<p.deathbombWindow-.2;
      if(rescue && !down.has('KeyX'))log('决死泼墨',wave+1,p.bombs,p.weapon);
      press('KeyX',rescue);
      for(let j=1;j<=3;j++)press('Digit'+j,gun===j);
      steer(aim,focus);
      if(pen){
        const k=++pen.age/pen.duration;
        w.brush.pointerMove(1,...pen.sample(k),k>=1);
        if(k>=1||!w.brush.active)pen=null;
      }
      rec.tick();
      const row=pattern.at(-1);
      if(row && row.seal===undefined && n.marks.length>=row.wave){
        row.seal=n.marks[row.wave-1];
        if(wave%3!==2 && n.countered)row.order=true;
        row.battle=+(w.t-row.t).toFixed(2);
        row.lives=p.lives;
        row.gold=!!n.gold[Math.floor((row.wave-1)/3)];
      }
    }
    return false;
  };
  rec.stats=()=>({route:n.seed,contact:n.contact,pattern,score:w.score,graze:w.graze,lives:p.lives,stamps:n.marks,gold:n.gold,
    skills:w.progression.passiveHud().map(({id,name,triggers})=>({id,name,triggers}))});
}
