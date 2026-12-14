// 宝塔与蜃战。铁索接真实挂点，浪头在背景通道合成，灯舟的反击线沿途掠过浪面。
import { lerp, TAU } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { LANDING, TIDE, type Ebb, type Landing } from '../stages/stage2_tide';
import { drawPaperKite, drawRiverFleet } from './river-fleet';
import { cargo, drawBearer, drawTowerSeals } from './river-fork';
import { PAL as P } from './style';

type Ctx = CanvasRenderingContext2D;
type Label = Parameters<typeof drawRiverFleet>[3];
type Arrow = Parameters<typeof drawRiverFleet>[4];
const gold = '#ffdc85', jade = '#83ffde', ink = '#12222c';

function rim(c: Ctx, color: string, width = 4) {
  c.strokeStyle = ink; c.lineWidth = width + 4; c.stroke();
  c.strokeStyle = color; c.lineWidth = width; c.stroke();
}

function ring(c: Ctx, x: number, y: number, radius: number, color: string, fraction = 1) {
  c.beginPath(); c.arc(x, y, radius, -TAU / 4, TAU * (fraction - .25));
  rim(c, color);
}

// 扇骨预示每发弹的初始方向。退潮的青浪比楼锁更宽，沿中间一路再引出一道长线。
function volley(c: Ctx, n: Enemy, w: World, ebb?: Ebb, raysFrom=n.data.volley) {
  const { start, warn } = ebb ?? n.data.volley;
  const t = Math.min(1, (w.t - start) / warn);
  if (!ebb && n.data.volley.cross) {
    const {angle,cross}=n.data.volley;
    const color=n.x<450?'#80faff':'#ff9ded';
    c.save();
    c.translate(n.x,n.y);
    c.rotate(angle);
    ring(c,0,0,lerp(86,43,t),color);
    c.setLineDash([17,13]);
    c.lineDashOffset=-t*60;
    c.beginPath();
    c.moveTo(58,0);c.lineTo(cross-49,0);
    c.moveTo(cross+49,0);c.lineTo(cross+151,0);
    rim(c,color,4);
    c.setLineDash([]);
    ring(c,lerp(63,cross-60,t),0,13,color);
    c.restore();
    return;
  }
  const rays = ebb?.angles.length ?? Math.round(raysFrom.count * w.difficulty.count);
  c.save();
  c.translate(n.x, n.y);
  const color = t > .72 ? '#fff1d2' : ebb ? jade : '#ffa2ff';
  const r = ebb?.radius ?? 42;
  ring(c, 0, 0, lerp(86, r, t), color);
  c.setLineDash([8, 7]);
  c.lineDashOffset = -t * 42;
  c.beginPath();
  for (let i = 0; i < rays; i++) {
    const a = ebb ? ebb.angles[i] : raysFrom.angle + (i / (rays - 1) - .5) * raysFrom.spread;
    const from = ebb ? r : 64;
    c.moveTo(Math.cos(a) * from, Math.sin(a) * from);
    const length = !ebb ? 150 : i === (rays - 1) / 2 ? 420 : 226;
    c.lineTo(Math.cos(a) * length, Math.sin(a) * length);
  }
  rim(c, ebb ? '#83eaff' : '#ec8dff', 3);
  c.restore();
}

// 隔环侧立。塔檐下沉或壳铰外翻时铜链跟随两端，断锁时一起撤走。
function chain(c: Ctx, n: Enemy, body: Enemy) {
  const anchor: Enemy = n.data.tier || body;
  const { x, y } = anchor.anchor(n.data.socket || 'core');
  const dx = n.x - x, dy = n.y - y;
  const span = Math.hypot(dx, dy) - 41;
  if (span < 8) return;
  c.save();
  c.translate(x, y); c.rotate(Math.atan2(dy, dx));
  const steps = Math.ceil(span / 16), step = span / steps;
  const loose = Math.min(16,span*.09)*(1-(anchor.data.windup??0));
  const sway = loose*(dx/(span+41)+.45*Math.sin(n.age*3.4));
  const links = new Path2D(), gleam = new Path2D();
  for (let i = 0; i < steps; i++) {
    const t=(i+.5)/steps,px=t*span,py=sway*4*t*(1-t);
    const r=i%2 ? 2 : 5.2;
    links.moveTo(px+10,py);
    links.ellipse(px,py,10,r,0,0,TAU);
    gleam.moveTo(px-10,py);
    gleam.ellipse(px,py,10,r,0,Math.PI,1.65*Math.PI);
  }
  c.strokeStyle='#271917'; c.lineWidth=7; c.stroke(links);
  c.strokeStyle='#b77632'; c.lineWidth=4.2; c.stroke(links);
  c.strokeStyle=n.data.charging?'#fff9b5':'#ffda83'; c.lineWidth=2.5; c.stroke(gleam);
  c.restore();
}

// 楼锁上方先亮出船篷和绳结，开锁时再在同一舷画出实物。字签避开下方扇弹。
function dockChoice(c:Ctx, body:Enemy, n:Enemy, label:Label) {
  const d=Math.sign(n.x-450);
  if(!d){
    label(n.x,n.y-104,'中楼补墨','#cfeeff');
    return;
  }
  const cross=d!==body.data.shellExit;
  const color=cross?gold:jade;
  label(n.x,n.y-104,cross?'对岸拉珠':'同岸挡弹',color);
  c.beginPath();
  if(cross){
    c.moveTo(n.x-36,n.y-59);
    c.bezierCurveTo(n.x+30,n.y-59,n.x,n.y-86,n.x-11,n.y-62);
    c.bezierCurveTo(n.x-20,n.y-38,n.x+17,n.y-43,n.x+8,n.y-63);
    c.lineTo(n.x+36,n.y-59);
  }else{
    c.moveTo(n.x-41,n.y-53);c.quadraticCurveTo(n.x,n.y-83,n.x+41,n.y-53);
    c.lineTo(n.x,n.y-46);c.closePath();c.fillStyle='#194848';c.fill();
  }
  rim(c,color,4);
}

function landing(c:Ctx, path:Landing, jewel:Enemy, w:World, label:Label, arrow:Arrow) {
  const {boat,side,guarding,hooked,pull,rammedAt}=path;
  const {half,stern,bow,start,end,y}=LANDING;
  if(path.sameBank){
    const x=boat.x;
    const flash=Math.max(0,1-(w.t-(path.hitAt??-1))/.32);
    c.save();
    c.globalAlpha=guarding?1:.55;
    c.fillStyle=guarding?'#56f4c82a':'#56f4c810';
    c.fillRect(x-half,stern,half*2,1200-stern);
    // 进带后，两侧水帘从篷顶垂到屏幕下方。斜射的弹在触帘处溅开。
    if(guarding){
      c.fillStyle='#73ffda50';
      for(const side of [-1,1]){
        const edge=x+side*half;
        c.fillRect(edge-4,bow,8,1200-bow);
        c.beginPath();c.moveTo(edge,bow);c.lineTo(edge,1200);
        c.strokeStyle=jade;c.lineWidth=2;c.stroke();
      }
    }
    c.setLineDash([24,16]);
    c.beginPath();
    if(guarding){c.moveTo(x-half,stern);c.lineTo(x+half,stern);}
    else{c.moveTo(x-half,1190);c.lineTo(x-half,stern);c.lineTo(x+half,stern);c.lineTo(x+half,1190);}
    rim(c,jade,3);c.setLineDash([]);
    c.beginPath();c.moveTo(x-half,bow);c.lineTo(x+half,bow);c.lineTo(x,bow+38);c.closePath();
    c.fillStyle=guarding?'#2ea38fb8':'#14435b8c';c.fill();
    for(let i=-2;i<3;i++){c.moveTo(x,bow+38);c.lineTo(x+i*half/3,bow);}
    rim(c,jade,3);
    if(flash && path.hitX!=null && path.hitY!=null){
      c.globalAlpha=flash;
      c.beginPath();c.arc(path.hitX,path.hitY,8+21*(1-flash),0,TAU);
      c.strokeStyle='#fff9db';c.lineWidth=4*flash;c.stroke();
    }
    c.restore();
    if(!guarding)arrow(x,stern+64,Math.PI/2,jade);
    label(450-side*86,stern+72,guarding?'船篷挡弹':'飞到船后',jade);
    return;
  }
  const post=450+side*end;
  if(rammedAt){
    if(w.t-rammedAt<1.12)label(450,715,'撞珠破浪',gold);
    return;
  }
  const x=450+side*end*pull;
  c.save();
  c.beginPath();c.moveTo(boat.x-side*48,boat.y+8);c.lineTo(post,y);c.lineTo(x,y);
  c.quadraticCurveTo(x,jewel.y+193+62*(1-pull),jewel.x,jewel.y+46);
  rim(c,'#b47d32',7);
  c.setLineDash([11,9]);c.lineDashOffset=-w.t*85;c.strokeStyle=gold;c.lineWidth=4;c.stroke();c.setLineDash([]);
  if(!hooked){
    c.setLineDash([13,12]);c.beginPath();
    c.moveTo(450-start,1190);c.lineTo(450-start,stern);c.lineTo(450+start,stern);c.lineTo(450+start,1190);
    rim(c,gold,2);c.setLineDash([]);
  }
  ring(c,post,y,29,gold);ring(c,x,y,42,hooked?jade:gold);
  for(let step=0;step<3;step++){
    const f=(w.t*.88+step/3)%1;
    if(f*end>pull*end+46 && f*end<end-30)arrow(450+side*f*end,y,side<0?Math.PI:0,gold);
  }
  c.restore();
  label(450-side*196,y,hooked?(side<0?'向左拉绳':'向右拉绳'):'飞到河心',gold);
}

// 青铜护瓣向外翻，六片之间的空隙与真实射击倍率同步。开瓣时围出可圈的金边。
function petals(c:Ctx,n:Enemy) {
  const k:number=n.data.bloom;
  if(k===undefined)return;
  c.save();
  c.translate(n.x,n.y);
  const inner=19+21*k, outer=45+32*k;
  c.rotate(k*.28);
  c.fillStyle='#0e3549ce';
  for(let i=0;i<6;i++){
    c.rotate(TAU/6);
    c.beginPath();c.moveTo(-15,-inner);
    c.quadraticCurveTo(-21,-outer+9,0,-outer);
    c.quadraticCurveTo(21,-outer+9,15,-inner);
    c.quadraticCurveTo(0,-inner-6,-15,-inner);
    c.fill();
    rim(c,k>.6?gold:'#80c5c2',2.3);
    c.beginPath();c.moveTo(0,4-inner);c.lineTo(0,-outer+7);
    c.strokeStyle=k>.6?gold:jade;c.lineWidth=2.2;c.stroke();
  }
  c.restore();
}

function objectives(c: Ctx, e: Enemy, w: World, label: Label, arrow: Arrow) {
  const { partType, pearl, axle } = e.data;
  const parts: Enemy[] = e.data.parts;
  const pulse = .5 + .5 * Math.cos(w.real * 4);
  // 接潮后正下方是扇浪，题签放在避开灯舟的那一侧。辨珠时两侧有虚珠，仍标在下方。
  function aim(n: Enemy, message: string) {
    if (partType === 'phantom' && parts.length) label(n.x, n.y + 112, message, jade);
    else label(n.x - 185 * (e.data.dock ?? e.data.bank ?? -1), n.y + 11, message, jade);
  }
  if (axle && !axle.dead) {
    const loose=parts.every(n=>n.dead);
    if(axle.data.volley){
      volley(c,axle,w);
      const echo=axle.data.echo;
      if(echo){
        c.save();
        c.translate(echo.x-axle.x,0);
        c.globalAlpha=.76;
        // 倒影和实轴隔岸同时瞄准。倒影仅是弹源，青色双环与可圈的金瓣分开。
        ring(c,axle.x,axle.y,26,jade);
        volley(c,axle,w,undefined,echo);
        c.restore();
      }
    }
    petals(c,axle);
    ring(c,axle.x,axle.y,loose?61:48,jade,axle.hpFrac);
    const name=axle.data.weakLabel;
    if(loose){
      const text=axle.data.charging?'圈住'+name:axle.data.bloomBroken?'追击'+name:'射击'+name;
      label(axle.x+(axle.x>450?-149:149),axle.y+8,text,jade);
    }
  }
  if (pearl && !pearl.dead && !pearl.invulnerable) {
    // 真珠有两道向外的涟漪，侧面的幻珠继续留给玩家判断是否需要先清。
    for (let i = 0; i < 2; i++) {
      const t = (w.real * .72 + .5 * i) % 1;
      c.globalAlpha = 1 - .77 * t;
      c.beginPath(); c.ellipse(pearl.x, pearl.y, 55 + 34 * t, 46 + 26 * t, 0, 0, TAU);
      rim(c, jade, 3);
    }
    c.globalAlpha = 1;
    petals(c,pearl);
    if(pearl.data.volley)volley(c,pearl,w);
    if(e.data.landing){
      landing(c,e.data.landing,pearl,w,label,arrow);
    }else aim(pearl, pearl.data.charging?'圈实珠截浪':'射击实珠');
  }
  for (const n of parts) {
    if (n.dead || n.sealed > 0) continue;
    if (n.data.tier || partType === 'heart') chain(c, n, e);
    if (partType === 'phantom') continue;
    if (n.data.volley) volley(c, n, w);
    const color = partType === 'heart' ? jade : gold;
    if (n.hpFrac < .99) ring(c, n.x, n.y, 54, color, n.hpFrac);
    else {
      c.beginPath();
      for (const d of [-1, 1]) {
        const x = n.x + (54 + pulse * 7) * d;
        c.moveTo(x + d * 9, n.y - 11); c.lineTo(x, n.y); c.lineTo(x + d * 9, n.y + 11);
      }
      rim(c, color, 3);
    }
    if(partType==='lock' && !e.data.dockChosen) dockChoice(c,e,n,label);
    else if (partType === 'hinge') {
      const chosen = parts.some(other => other.dead || other.sealed > 0);
      const side = n.x < 450 ? '左' : '右';
      label(n.x, n.y + 93, chosen ? '再开' + side + '锁' : side + '渡口', color);
    } else if (partType === 'heart') {
      petals(c,n);
      if (n.data.launch) drawTowerSeals(c,n,w);
      aim(n, n.data.launch ? '金印截浪' : n.data.charging ? '圈塔心截浪' : '射击塔心');
    }
  }
  // 船工的纸鸢沿用救舟后的动作。同一帧可有多船分别击中不同机关。
  for (const boat of w.enemies) {
    if (!boat.dead && boat.data.cue === 'castOff' && (boat.data.lampBearer || boat.data.escortTarget || w.t - boat.data.savedAt < 1.3))
      drawRiverFleet(c, boat, w, label, arrow);
  }
}

// 每艘船发出一缕收束向目标的金色水线。尾端留白，能看到船工推波的起点。
function wake(c: Ctx, boat: Enemy, target: Enemy, t: number) {
  const side = (boat.x - target.x) / 450;
  const at = (u: number) => ({
    x: lerp(boat.x, target.x, u) + side * Math.sin(u * Math.PI) * 178,
    y: lerp(boat.y - 34, target.y, u),
  });
  c.beginPath();
  for (let j = 0; j <= 12; j++) {
    const p = at(lerp(Math.max(0, t - .58), t, j / 12));
    c.lineTo(p.x, p.y);
  }
  c.strokeStyle = '#ffac3b83'; c.lineWidth = 18; c.stroke();
  c.strokeStyle = P.glowFire; c.lineWidth = 8; c.stroke();
  c.strokeStyle = P.glowWhite; c.lineWidth = 3; c.stroke();
  // 船工再次放出道中用过的纸鸢。前后两次回援由同一造型串起来。
  const tip = at(t), tail = at(t - .03);
  drawPaperKite(c, tip.x, tip.y, Math.atan2(tip.y - tail.y, tip.x - tail.x), t);
}

function tide(c: Ctx, boat: Enemy, w: World, label: Label, arrow: Arrow) {
  drawBearer(c,boat,w);
  if (boat.data.towerSeals) cargo(c,boat,boat.data.towerSeals);
  const { mode, progress, remaining, crew, counter, target } = boat.data;
  const x = boat.x, y = boat.y + TIDE.offset;
  if (mode === 'incoming') {
    const color = progress > 0 ? jade : gold;
    c.beginPath(); c.arc(x, y, TIDE.radius, 0, TAU);
    c.fillStyle = '#ffdc851c'; c.fill();
    rim(c, color);
    if (progress > 0) {
      ring(c, x, y, TIDE.radius - 10, jade, progress);
    } else {
      const dir = Math.atan2(w.player.y - y, w.player.x - x);
      const r = TIDE.radius + 22 + 12 * Math.cos(w.real * 7);
      arrow(x + r * Math.cos(dir), y + r * Math.sin(dir), dir + Math.PI, color);
    }
    const hint = progress > 0 ? '保持位置' : remaining < 1.15 ? '快进金环' : '进圈稍停';
    label(x + (x < 450 ? 278 : -278), y - 42, hint, color);
  } else if (mode === 'miss') {
    volley(c, target, w, boat.data.ebb);
  } else if (mode === 'return') {
    for (const ally of crew as Enemy[]) wake(c, ally, target, counter);
    wake(c, boat, target, counter);
    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.beginPath(); c.ellipse(w.player.x, w.player.y, 39, 56, 0, 0, TAU); c.fill();
    c.restore();
    ring(c, target.x, target.y, 95 - 32 * counter, gold);
    label(450, y, crew.length ? crew.length + ' 艘灯舟回援' : '反潮破阵', gold);
  }
}

function home(c: Ctx, boat: Enemy, w: World) {
  const pearl: Enemy | undefined = boat.data.pearl;
  const t = w.real;
  c.globalAlpha = boat.alpha;
  drawBearer(c,boat,w);
  if (pearl && !pearl.dead) {
    c.beginPath(); c.moveTo(pearl.x, pearl.y);
    c.quadraticCurveTo(boat.x, pearl.y - 54, boat.x, boat.y - 38);
    c.setLineDash([8, 15]); c.lineDashOffset = -t * 86;
    rim(c, gold, 3); c.setLineDash([]);
  }
  for (let i = 0; i < 3; i++) {
    const age = (t * .75 + i / 3) % 1;
    c.globalAlpha = (1 - age) * .82 * boat.alpha;
    c.beginPath(); c.ellipse(boat.x, boat.y + 24, 74 + 75 * age, 14 + 38 * age, 0, 0, TAU);
    c.strokeStyle = gold; c.lineWidth = 2.5; c.stroke();
  }
}

export function drawRiverEncounter(c: Ctx, e: Enemy, w: World, marker: Label, arrow: Arrow) {
  const { cue, braces } = e.data;
  const passage = cue === 'fork' || cue === 'riverEscort' || cue === 'riverSeal' || cue === 'castOff';
  if (cue !== 'riverBoss' && cue !== 'tide' && cue !== 'home' && cue !== 'lanternRun' && !braces && !passage)
    return drawRiverFleet(c, e, w, marker, arrow);

  c.save();
  const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
  c.translate(450, 600); c.scale(zoom, zoom); c.translate(-450 - post.shake[0], -600 - post.shake[1]);
  const label: Label = (x, y, message, color) => {
    const near = Math.abs(w.player.x - x) < 185 && Math.abs(w.player.y - y) < 79;
    marker(x, near ? y + 160 : y, message, color);
  };
  if (cue === 'riverBoss') objectives(c, e, w, label, arrow);
  else if (cue === 'tide') tide(c, e, w, label, arrow);
  else if (cue === 'home') home(c, e, w);
  else drawRiverFleet(c, e, w, label, arrow);
  c.globalAlpha = 1;
  // 弹道经过题签、铜链、灯舟时保留可见的弹体。
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = ink; c.beginPath();
  for (const b of w.bullets.list) if (!b.dead) {
    c.moveTo(b.x + b.size + 7, b.y); c.arc(b.x, b.y, b.size + 7, 0, TAU);
  }
  if (e.data.partType === 'lock' || e.data.landing || cue === 'tide' || passage) {
    c.moveTo(w.player.x + 29, w.player.y);
    c.ellipse(w.player.x, w.player.y, 29, 40, 0, 0, TAU);
  }
  if (cue === 'lanternRun') {
    // 追灯时机身会穿过灯瓣。敌灯从上游切进来，不能被莲灯或题签盖住。
    const p = w.player;
    c.moveTo(p.x + 42, p.y); c.ellipse(p.x, p.y, 42, 48, 0, 0, TAU);
    for (const n of w.enemies) if (!n.dead && n.data.contentRole === 'normal') {
      c.moveTo(n.x + n.radius + 9, n.y); c.arc(n.x, n.y, n.radius + 9, 0, TAU);
    }
  }
  c.fill();
  c.restore();
}
